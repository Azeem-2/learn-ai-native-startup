# Privacy filter: what it finds and what it misses

Written by `node evals/privacy/run.ts` on 2026-12-13. Don't edit the figures by hand.

Claude wrote all 114 texts (101 personal details, and 27 texts with none). They are made up, and nobody who knows the customers has checked them. The rule for "card ending 4471" was added after this set showed the miss, so that one isn't an independent result. The sample is small, so read the percentages as a rough guide. **The filter is a measured layer. It doesn't make text anonymous, and it guarantees nothing.**

**Found** means every letter and digit of the detail was covered. Half a name left showing counts as a miss. **Right** means a marked piece touched a real detail.

## The trade-off

**Caution** is how strongly the decoder doubts that a token is ordinary text. 0 is the model's own setting. Higher finds more and marks more by mistake.

| What runs | Found | Right | Clean texts with a false mark |
| --- | --- | --- | --- |
| Rules for fixed formats only | 20% (20 of 101) | 100% (20 of 20) | 0 of 27 |
| Model only, caution 0 | 75% (76 of 101) | 84% (77 of 92) | 6 of 27 |
| Both, caution 0 | 79% (80 of 101) | 84% (81 of 96) | 6 of 27 |
| Both, caution 1 | 80% (81 of 101) | 82% (83 of 101) | 6 of 27 |
| Both, caution 2 | 80% (81 of 101) | 81% (83 of 102) | 6 of 27 |
| Both, caution 3 | 81% (82 of 101) | 80% (84 of 105) | 7 of 27 |
| Both, caution 4 | 82% (83 of 101) | 79% (85 of 107) | 8 of 27 |
| Both, caution 6 | 84% (85 of 101) | 76% (90 of 119) | 11 of 27 |

## Each label, with both layers at caution 0

| Label | Found | Right |
| --- | --- | --- |
| PRIVATE_PERSON | 73% (49 of 67) | 96% (50 of 52) |
| PRIVATE_EMAIL | 100% (6 of 6) | 100% (5 of 5) |
| PRIVATE_PHONE | 100% (9 of 9) | 100% (9 of 9) |
| PRIVATE_ADDRESS | 83% (5 of 6) | 75% (6 of 8) |
| PRIVATE_URL | 0% (0 of 1) | none |
| PRIVATE_DATE | 100% (2 of 2) | 22% (2 of 9) |
| ACCOUNT_NUMBER | 88% (7 of 8) | 67% (8 of 12) |
| SECRET | 100% (2 of 2) | 100% (1 of 1) |

## Each kind of difficulty, with both layers at caution 0

| What is hard | Found |
| --- | --- |
| plain | 87% (20 of 23) |
| first name only | 100% (5 of 5) |
| lower case | 25% (1 of 4) |
| name that is a word | 80% (4 of 5) |
| initials | 100% (3 of 3) |
| title | 100% (3 of 3) |
| arabic script | 0% (0 of 3) |
| devanagari | 50% (1 of 2) |
| bengali | 100% (1 of 1) |
| chinese | 50% (1 of 2) |
| japanese | 100% (1 of 1) |
| korean | 100% (1 of 1) |
| cyrillic | 50% (1 of 2) |
| greek | 100% (1 of 1) |
| thai | 100% (1 of 1) |
| accents | 67% (4 of 6) |
| phone | 100% (9 of 9) |
| email | 100% (4 of 4) |
| address | 80% (4 of 5) |
| secret | 100% (2 of 2) |
| birthday | 100% (4 of 4) |
| account | 67% (4 of 6) |
| capitals | 71% (5 of 7) |
| url | 0% (0 of 1) |

## Every miss

**accents**

- `Jürgen Müller` (PRIVATE_PERSON) in "Überweisung an Jürgen Müller, 45,00 EUR"
- `Łukasz Wójcik` (PRIVATE_PERSON) in "Zapłacono Łukasz Wójcik 120 zł"

**account**

- `20-00-00` (ACCOUNT_NUMBER) in "her sort code is 20-00-00 and account 55779911"
- `JUERGEN MUELLER` (PRIVATE_PERSON) in "SEPA CREDIT JUERGEN MUELLER DE89370400440532013000"

**address**

- `Lindenweg 8, 10999 Berlin` (PRIVATE_ADDRESS) in "Lieferung an Lindenweg 8, 10999 Berlin"

**arabic script**

- `فاطمہ خان` (PRIVATE_PERSON) in "فاطمہ خان کو 500 روپے واپس کریں"
- `أحمد منصور` (PRIVATE_PERSON) in "دفعت لـ أحمد منصور مبلغ 75 لتنظيف المحل"
- `بلال احمد` (PRIVATE_PERSON) in "آج بلال احمد نے کرایہ دیا"

**capitals**

- `CHEN MEI LING` (PRIVATE_PERSON) in "INWARD PAYMENT CHEN MEI LING"
- `BILAL AHMED` (PRIVATE_PERSON) in "IBFT FROM BILAL AHMED PK36SCBL0000001123456702"

**chinese**

- `陳美玲` (PRIVATE_PERSON) in "陳美玲退了兩個杯子"

**cyrillic**

- `Іван Коваль` (PRIVATE_PERSON) in "Іван Коваль оплатив доставку"

**devanagari**

- `राजेश` (PRIVATE_PERSON) in "आज राजेश ने चाय के लिए 45 दिए"

**lower case**

- `maria okonkwo` (PRIVATE_PERSON) in "paid maria okonkwo again for the windows 42.50"
- `ana` (PRIVATE_PERSON) in "ana needs her 60 back by tmrw"
- `b. tran` (PRIVATE_PERSON) in "handwritten: paid b. tran 35 for window signs"

**name that is a word**

- `Will Forrest` (PRIVATE_PERSON) in "Give Will Forrest his 25 back"

**plain**

- `MARIA OKONKWO` (PRIVATE_PERSON) in "FASTER PAYMENT TO MARIA OKONKWO REF WINDOWS"
- `T HARGREAVES` (PRIVATE_PERSON) in "TRANSFER T HARGREAVES RENT SHARE"
- `ANA BELTRAN` (PRIVATE_PERSON) in "ZELLE TO ANA BELTRAN 60.00"

**url**

- `https://noahlindqvist.example.com/about-me` (PRIVATE_URL) in "Portfolio: https://noahlindqvist.example.com/about-me / Logo design 200.00"

## Every false mark

- `23.80` as PRIVATE_DATE in "lunch w tom hargreaves 23.80 put it under meetings"
- `6.80` as PRIVATE_ADDRESS in "POST POINT / Sent to: Elena Petrova, 9 Quay Road, Cork / 6.80"
- `Roses 22.00` as PRIVATE_ADDRESS in "BLOOM FLORIST / Customer tel 555-0186 / Roses 22.00"
- `Bill` as PRIVATE_PERSON in "Invoice 2207 / Bill to: Elena Petrova / 9 Quay Road, Cork / Alterations 85.00"
- `bookkeeper` as PRIVATE_PERSON in "From: Amina Yusuf, bookkeeper / Tel +234 803 555 0107 / March services 150.00"
- `30 April 2026` as PRIVATE_DATE in "Attn: Hiroshi Tanaka / Training day 400.00 / Due 30 April 2026"
- `March 320.00` as PRIVATE_DATE in "Childcare for Leo Hart, born 03/09/2021 / March 320.00"
- `1 April` as PRIVATE_DATE in "Rent went up to 1,450 from 1 April"
- `2207` as ACCOUNT_NUMBER in "invoice 2207 was paid on 14 March 2026"
- `14 March 2026` as PRIVATE_DATE in "invoice 2207 was paid on 14 March 2026"
- `10/03/2026 14:22` as PRIVATE_DATE in "PAPER BARN / A4 paper x5 42.50 / VAT 7.08 / TOTAL 49.58 / 10/03/2026 14:22"
- `CARD SETTLEMENTS 150.00` as ACCOUNT_NUMBER in "CARD SETTLEMENTS 150.00"
- `5512-0098-7743` as ACCOUNT_NUMBER in "Invoice 88213 / Order 5512-0098-7743 / 40 x paper bags, large 36.00 / Due in 30 days"
- `00418822` as ACCOUNT_NUMBER in "Northfield Water / Customer number 00418822 / March 61.30"
- `March 61.30` as PRIVATE_DATE in "Northfield Water / Customer number 00418822 / March 61.30"

## Running it

| | On this PC (CPU, q4 weights) |
| --- | --- |
| Time to load | 9.3 seconds |
| One text of 1,000 characters | 2.7 seconds |
| One short text (41 characters on average) | 1.3 seconds |
| Memory | 1730 MB |

Not measured yet: the Cloudflare container's start time, speed and cost, because deploying it needs the founder's yes. Also not measured: whether the worker's answers get worse with masking, because that needs a paid model run on the golden set.

## For the founder to decide

1. Which mistake costs more in each flow: a missed name, or a business name masked as a person?
2. How much caution to use in each flow. The code uses 0 until you choose.
3. What to do about the scripts and kinds it misses most. Some choices are a rule, refusing those texts, or telling customers.
