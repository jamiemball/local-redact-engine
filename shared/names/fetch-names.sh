#!/bin/sh
# Downloads the name-list sources used by build-names.mjs into .cache/names (about 12 MB). Generic client name; no personal data sent.
set -e
mkdir -p .cache/names .cache/tools && cd .cache/names
UA="Mozilla/5.0 (compatible; name-list-build)"
for f in dist.female.first dist.male.first dist.all.last; do curl -sSfL -o $f https://www2.census.gov/topics/genealogy/1990surnames/$f; done
O=https://www.ons.gov.uk/file?uri=/peoplepopulationandcommunity/birthsdeathsandmarriages/livebirths/datasets
curl -sSfL -A "$UA" -o ons-girls-2025.xlsx "$O/babynamesenglandandwalesbabynamesstatisticsgirls/2025/2025girlsbabynames.xlsx"
curl -sSfL -A "$UA" -o ons-boys-2025.xlsx "$O/babynamesenglandandwalesbabynamesstatisticsboys/2025/2025boysbabynames.xlsx"
Q='SELECT DISTINCT ?l WHERE { VALUES ?t { wd:Q202444 wd:Q12308941 wd:Q11879590 wd:Q3409032 } ?n wdt:P31 ?t; rdfs:label ?l. FILTER(LANG(?l)="en") }'
curl -sS -A "$UA" -G --data-urlencode "query=$Q" -H 'Accept: text/csv' https://query.wikidata.org/sparql -o wd-given.csv
Q='SELECT ?l WHERE { ?n wdt:P31 wd:Q101352; wikibase:sitelinks ?s. FILTER(?s > 0) ?n rdfs:label ?l. FILTER(LANG(?l)="en") } LIMIT 100000'
curl -sS -A "$UA" -G --data-urlencode "query=$Q" -H 'Accept: text/csv' https://query.wikidata.org/sparql -o wd-family.csv
G=https://download.geonames.org/export/dump
for f in cities15000 GB IE; do curl -sSfL -A "$UA" -o $f.zip $G/$f.zip; unzip -o -q $f.zip $f.txt; done
cd ../tools && [ -f package.json ] || npm init -y >/dev/null; npm install --ignore-scripts wordlist-english@1.2.1
