"""Writes the bird CSVs of the country packs, and marks the Quick list (the most recorded birds) in them.
Species and record counts: GBIF.org occurrence records (human observations, 2016-2025).
English names: iNaturalist, else GBIF. Run it, then build_config.py. Columns: ScientificName,CommonName,Quick."""
import collections, concurrent.futures, csv, json, sys, time, urllib.parse, urllib.request

GBIF = "https://api.gbif.org/v1/"
AVES = 212
MIN_RECORDS = 5   # fewer records than this in a whole country: left out
QUICK = 50
COUNTRIES = {"IN": "india_birds.csv", "GB": "uk_birds.csv", "DE": "germany_birds.csv", "IT": "italy_birds.csv"}
# Kaziranga keeps its species; only the Quick marks are added, from the records in this box.
KAZIRANGA = ("kaziranga_birds_test.csv", {"decimalLatitude": "26.5,26.8", "decimalLongitude": "93.1,93.65"})

def get(url):
    for wait in (2, 5, 15, None):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "species-list-builder"}), timeout=60) as r:
                return json.load(r)
        except Exception:
            if wait is None:
                raise
            time.sleep(wait)

def counts(area):
    """{GBIF species key: number of records} for the birds of an area."""
    q = {"classKey": AVES, "basisOfRecord": "HUMAN_OBSERVATION", "occurrenceStatus": "PRESENT", "year": "2016,2025",
         "limit": 0, "facet": "speciesKey", "facetLimit": 1000, **area}   # 1000 is the most GBIF returns at once
    out, offset = {}, 0
    while True:
        facets = get(GBIF + "occurrence/search?" + urllib.parse.urlencode({**q, "facetOffset": offset}))["facets"]
        page = facets[0]["counts"] if facets else []
        out.update({int(c["name"]): c["count"] for c in page})
        if len(page) < 1000:
            return out
        offset += 1000

def inat_names():
    out, page = {}, 1
    while True:
        r = get("https://api.inaturalist.org/v1/observations/species_counts?taxon_id=3&quality_grade=research&locale=en"
                "&per_page=500&page=%d" % page)
        for x in r["results"]:
            if x["taxon"].get("preferred_common_name"):
                out[x["taxon"]["name"]] = x["taxon"]["preferred_common_name"]
        if page * 500 >= r["total_results"] or not r["results"]:
            return out
        page += 1
        time.sleep(1)

def latin(key):
    return key, get(GBIF + "species/%d" % key).get("canonicalName", "")

def gbif_name(key):
    r = get(GBIF + "species/%d/vernacularNames?limit=500" % key)["results"]
    names = collections.Counter(x["vernacularName"] for x in r if x.get("language") == "eng")
    return key, names.most_common(1)[0][0] if names else ""

def write(path, rows, top):
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["ScientificName", "CommonName", "Quick"])
        for n, c in sorted(rows):
            w.writerow([n, c, "1" if n in top else ""])

pool = concurrent.futures.ThreadPoolExecutor(8)
names_job = pool.submit(inat_names)
areas = {code: {k: v for k, v in counts({"country": code}).items() if v >= MIN_RECORDS} for code in COUNTRIES}
local = counts(KAZIRANGA[1])
sci = dict(pool.map(latin, set(local).union(*areas.values())))
english = names_job.result()
missing = {k for a in areas.values() for k in a if len(sci[k].split()) == 2 and sci[k] not in english}
fallback = dict(pool.map(gbif_name, missing))

for code, path in COUNTRIES.items():
    keys = [k for k in sorted(areas[code], key=areas[code].get, reverse=True) if len(sci[k].split()) == 2]
    rows = [(sci[k], english.get(sci[k]) or fallback.get(k, "")) for k in keys]
    write(path, rows, {sci[k] for k in keys[:QUICK]})
    print(path, len(rows), "species,", sum(not c for _, c in rows), "without English name; top:",
          ", ".join(c or n for n, c in rows[:12]))

path = KAZIRANGA[0]
with open(path, encoding="utf-8-sig", newline="") as f:
    rows = [(r["ScientificName"], r["CommonName"]) for r in csv.DictReader(f)]
have = {n for n, _ in rows}
top = [sci[k] for k in sorted(local, key=local.get, reverse=True) if sci[k] in have][:QUICK]
write(path, rows, set(top))
by = dict(rows)
print(path, len(rows), "species,", len(top), "Quick; top:", ", ".join(by[n] or n for n in top[:12]))
