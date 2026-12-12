#!/usr/bin/env python3
"""Refresh the site's data files.

- data/publications.json  <- Google Scholar profile (titles, authors, venue, citations, metrics)
                             enriched with OpenAlex (DOI, open-access PDF).
- data/github.json        <- public GitHub repositories.

Standard library only. Every source is optional: if one fails (e.g. Scholar
rate-limits the CI runner) the previous data for that source is kept.
Run: python3 scripts/update_data.py
"""
import datetime as dt
import html
import json
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

SCHOLAR_ID = "KHmw3P8AAAAJ"
OPENALEX_AUTHOR = "A5139641632"
GITHUB_USER = "gabman78"
ME = re.compile(r"\bG\.?\s*Mangiacapre\b|\bGabriele Mangiacapre\b", re.I)

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36"

# short venue labels, matched against the venue string or DOI
VENUES = [
    (r"IFIP Networking|ifipnetworking", "IFIP Networking"),
    (r"\bNOMS\b|noms", "IEEE NOMS"),
    (r"Smart Applications, Communications and Networking|smartnets", "IEEE SmartNets"),
    (r"arXiv", "arXiv"),
    (r"INFOCOM", "IEEE INFOCOM"),
    (r"GLOBECOM", "IEEE GLOBECOM"),
    (r"\bICC\b", "IEEE ICC"),
]

TOPICS = [
    (r"XAI|Explanation", "XAI"),
    (r"Adversarial|Attack", "Adversarial ML"),
    (r"Intrusion Detection|NIDS|\bIDS\b", "Intrusion Detection"),
    (r"Federated", "Federated Learning"),
    (r"Generative|GenAI|Synthetic", "GenAI"),
    (r"Continual|Incremental", "Continual Learning"),
    (r"Privacy", "Privacy"),
    (r"Medical|IoMT|Health", "IoMT"),
    (r"Dataset", "Datasets"),
    (r"Traffic Classification|Traffic", "Network Traffic"),
]


def get(url, accept="text/html"):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": accept, "Accept-Language": "en"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", "replace")


def text(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s)).replace("\xa0", " ").strip()


def norm(t):
    return re.sub(r"[^a-z0-9]", "", t.lower())


def load(name, default):
    p = DATA / name
    try:
        return json.loads(p.read_text())
    except Exception:
        return default


def save(name, obj):
    DATA.mkdir(exist_ok=True)
    (DATA / name).write_text(json.dumps(obj, indent=2, ensure_ascii=False) + "\n")


def scholar():
    base = f"https://scholar.google.com/citations?user={SCHOLAR_ID}&hl=en"
    s = get(base + "&pagesize=100&sortby=pubdate")
    rows = re.findall(r'<tr class="gsc_a_tr">(.*?)</tr>', s, re.S)
    if not rows:
        raise RuntimeError("no publication rows (blocked?)")
    stats = [int(x) for x in re.findall(r'<td class="gsc_rsb_std">(\d+)</td>', s)]
    pubs = []
    for row in rows:
        title = text(re.search(r'class="gsc_a_at">(.*?)</a>', row, re.S).group(1))
        href = html.unescape(re.search(r'href="([^"]+)" class="gsc_a_at"', row).group(1))
        grays = [text(g) for g in re.findall(r'<div class="gs_gray">(.*?)</div>', row, re.S)]
        cit = re.search(r'class="gsc_a_ac[^"]*">(\d*)<', row)
        year = re.search(r'gsc_a_hc gs_ibl">(\d{4})', row)
        pubs.append({
            "title": title,
            "authors": [a.strip() for a in (grays[0] if grays else "").split(",") if a.strip()],
            "venue": grays[1] if len(grays) > 1 else "",
            "year": int(year.group(1)) if year else None,
            "citations": int(cit.group(1)) if cit and cit.group(1) else 0,
            "scholar": "https://scholar.google.com" + href,
        })
    metrics = {}
    if len(stats) >= 6:
        metrics = {"citations": stats[0], "h_index": stats[2], "i10_index": stats[4]}
    return {"url": base, "metrics": metrics}, pubs


def openalex():
    url = (f"https://api.openalex.org/works?filter=author.id:{OPENALEX_AUTHOR}&per_page=100"
           "&select=title,doi,publication_year,primary_location,open_access,cited_by_count,type,authorships")
    return json.loads(get(url, "application/json"))["results"]


def classify(p):
    blob = f"{p.get('venue', '')} {p.get('links', {}).get('doi', '')}"
    p["venue_short"] = next((label for rx, label in VENUES if re.search(rx, blob, re.I)), "")
    if re.search(r"arXiv|preprint", p.get("venue", ""), re.I):
        p["type"] = "preprint"
    elif re.search(r"journal|transactions|letters", p.get("venue", ""), re.I):
        p["type"] = "journal"
    else:
        p["type"] = "conference"
    p["topics"] = [label for rx, label in TOPICS if re.search(rx, p["title"], re.I)][:4]
    p["authors"] = [{"name": a, "me": bool(ME.search(a))} if isinstance(a, str) else a for a in p["authors"]]
    return p


def publications():
    old = load("publications.json", {"profile": {}, "items": []})
    profile, items = old.get("profile", {}), old.get("items", [])
    try:
        profile, fresh = scholar()
        # keep links we already resolved for papers Scholar still lists
        prev = {norm(p["title"]): p for p in items}
        for p in fresh:
            p["links"] = {**prev.get(norm(p["title"]), {}).get("links", {}), "scholar": p["scholar"]}
            p.pop("scholar")
        items = fresh
        print(f"scholar: {len(items)} publications", file=sys.stderr)
    except Exception as e:
        print(f"scholar failed, keeping previous data: {e}", file=sys.stderr)

    try:
        works = {norm(w["title"] or ""): w for w in openalex()}
        for p in items:
            w = works.get(norm(p["title"]))
            if not w:
                continue
            links = p.setdefault("links", {})
            if w.get("doi"):
                links["doi"] = w["doi"]
            oa = (w.get("open_access") or {}).get("oa_url")
            if oa:
                links["pdf"] = oa
            p["citations"] = max(p.get("citations", 0), w.get("cited_by_count") or 0)
            if not p.get("authors"):
                p["authors"] = [a["author"]["display_name"] for a in w.get("authorships", [])]
        print(f"openalex: matched {sum(1 for p in items if norm(p['title']) in works)}", file=sys.stderr)
    except Exception as e:
        print(f"openalex failed: {e}", file=sys.stderr)

    for p in items:
        m = re.search(r"arXiv[:\s]*(\d{4}\.\d{4,5})", p.get("venue", ""), re.I)
        if m:
            p.setdefault("links", {})["arxiv"] = f"https://arxiv.org/abs/{m.group(1)}"
        classify(p)

    items.sort(key=lambda p: (-(p.get("year") or 0), p["type"] == "preprint", -p.get("citations", 0)))
    profile["publications"] = len(items)
    profile.setdefault("url", f"https://scholar.google.com/citations?user={SCHOLAR_ID}")
    return {"updated": dt.date.today().isoformat(), "profile": profile, "items": items}


def github():
    old = load("github.json", {"repos": []})
    try:
        repos = json.loads(get(f"https://api.github.com/users/{GITHUB_USER}/repos?per_page=100&sort=pushed",
                               "application/vnd.github+json"))
        keep = ["name", "description", "html_url", "homepage", "language", "stargazers_count",
                "forks_count", "topics", "pushed_at", "fork", "archived"]
        out = [{k: r.get(k) for k in keep} for r in repos if not r.get("fork") and not r.get("private")]
        print(f"github: {len(out)} repos", file=sys.stderr)
        return {"updated": dt.date.today().isoformat(), "user": GITHUB_USER, "repos": out}
    except Exception as e:
        print(f"github failed, keeping previous data: {e}", file=sys.stderr)
        return old


if __name__ == "__main__":
    save("publications.json", publications())
    save("github.json", github())
