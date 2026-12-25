# Data Sources & Licensing Strategy

Status: initial research (2026-09-30). Everything below is a **candidate**. Terms, robots.txt, and data format must be checked per source before any fetcher is written; results recorded in the checklist at the bottom. "Not yet verified" means exactly that.

## Principles
- Prefer official downloads/APIs over scraping HTML. Respect robots.txt, ToS, rate limits.
- Store link + minimal structured facts (names, reg numbers, dates), not copyrighted full text/PDFs.
- Every fetched item records `source_url, fetched_at, checksum, license_note`.
- Facts (a registration number, a brand name) are generally not copyrightable, but database rights and ToS may still restrict bulk reuse; get legal review before mass import.

## Pakistan (priority 1)
| Source | Use | Notes |
|---|---|---|
| DRAP registered product database ([eapp.dra.gov.pk/WebProductIndex.php](https://eapp.dra.gov.pk/WebProductIndex.php), [DRAP database update notice](https://www.dra.gov.pk/news_updates/regulatory_updates/updated-database-of-pharmaceutical-and-biological-drug-product/)) | Registered products: name, dosage form, composition, reg no., date, holder, manufacturer | Search interface; unclear if human-drugs only or includes veterinary. **Verify scope and bulk-access terms.** |
| DRAP veterinary application lists ([e-services page](https://www.dra.gov.pk/e-services/online-data-verification/applications-for-pharmaceutical-drugs/)) | Search results indicate a veterinary applications spreadsheet and veterinary biologics list. | Applications are not registrations; do not treat as approved. Not yet verified by opening the file. |
| DRAP regulatory notices / alerts | Recalls, withdrawals | Link out, store summary |
| Livestock depts, UVAS, PMAS-AAUR, other vet universities, PVMC | Curricula, past-paper indexes, job/scholarship notices | Link to source; no rehosting |
| Manufacturer sites/product literature | Label info, pack sizes | Tag `manufacturer_supplied`; check each site's terms |

## India (priority 2)
| Source | Use | Notes |
|---|---|---|
| CDSCO veterinary drugs & vaccines approvals ([vet-data-2020-to-2022.pdf](https://cdsco.gov.in/opencms/export/sites/CDSCO_WEB/Pdf-documents/vet-data-2020-to-2022.pdf), [CDSCO approvals](https://cdsco.gov.in/opencms/opencms/en/Approval_new/)) | Approved veterinary drug/vaccine lists (name, strength, form) | PDFs; needs table extraction + manual review. Coverage/completeness not yet verified. |
| Veterinary Council of India, DAHD, ICAR, state vet universities | Education, jobs, notifications | Link out |

## International references (for clinical content and API-friendly data)
| Source | Use | Notes |
|---|---|---|
| FDA CVM / [openFDA animal & veterinary](https://open.fda.gov/apis/animalandveterinary/), [DailyMed](https://www.dailymed.nlm.nih.gov/) animal labels | Approved labels incl. dose, withdrawal (US context), adverse events | US government data, generally reusable, but **country-specific**: a US withdrawal time must never be shown as a Pakistan one. Confirm openFDA terms page. |
| EMA veterinary (Union Product Database, EPARs) | EU labels, MRLs | Verify reuse policy |
| Open-access journals, WHO/FAO/WOAH, Codex MRLs | Citations, background | Respect each license (CC-BY etc.) |

Textbooks (e.g. Plumb's, Merck Vet Manual) are copyrighted: cite as references only; never ingest text without a license.

## Per-source verification checklist (must be filled before building each fetcher)
- [ ] ToS read; commercial reuse allowed? (Y/N/unclear)
- [ ] robots.txt allows path
- [ ] Official API or bulk download exists
- [ ] Data fields available; update frequency
- [ ] Scope confirmed (veterinary vs human)
- [ ] Legal sign-off for bulk storage

Sources: DRAP portal, CDSCO, openFDA and DailyMed as linked above.

## Product pages: pictures, prices, rates (December 2026)
| Source | Used for | Terms |
|---|---|---|
| DailyMed (US National Library of Medicine) | Pack pictures, shown from its server and never copied; withdrawal wording | Labels are supplied by manufacturers, who may hold the copyright in the pictures. Credit and label link are shown. Remove a picture on request (delete it from `ProductLabel.photos`) |
| UK VMD product information | Withdrawal wording, link to the document | Open Government Licence |
| ExchangeRate-API open endpoint | USD/PKR conversion beside prices | Free without a key, may be cached, needs the credit link shown under the price table |
| Shops in `apps/pricing/data/shops.json` | Name of the listing, price, link | robots.txt allows it and is checked on every run. **Off until the owner has read each shop's terms** |
| UPSC (India) | Links to past papers (`apps/education/data/past_papers.json`) | Links only, nothing copied |
| Wikimedia Commons, Flickr (open licences) | Drug class photos in `web/public/classes` | Listed on `/credits` |

There is no openly licensed source of pack pictures for the UK, Canada, Pakistan or India; those products keep the drawn placeholder until a maker or store supplies one.
