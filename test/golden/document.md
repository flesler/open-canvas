<!-- page:1 -->

FINDINGS · MAR 9, 2026 · ANN LEE (KITCHEN)

# Half of the late orders start at the oven

1 · Plan · 2 · Method · 3 · Missing anchor

A second count found 81% on time against 80% here, in [#101](https://github.com/acme/app/pull/101) and the [#feedback](https://slack.example/archives/C1/p1) thread.

**50%** Late orders from the oven · **3.1% vs 4.8%** Complaints, morning vs evening · **About 40** Saved by a second oven

> **Recommendation** — Bake the bread batch before the pastries.

[“The oven queue is doing most of the damage.” · Bo Chen ↗](https://slack.example/archives/C1/p2) · [“Fridays are the exception.” · Cy Diaz ↗](https://slack.example/archives/C1/p3)

Raised by Bo Chen ↗


<!-- page:2 -->

PART 1 · FOR REVIEWERS

## Plan and open questions

### 1 · Write the new schedule · done

One page for the morning shift. Draft PR [#102](https://github.com/acme/app/pull/102).

### 2 · Try it for two weeks · done

14 shifts, 2 stores.

No cause logged (42). Late orders with no note from the driver; these need a call rather than a schedule change.

Traffic (27). Almost all on the bridge route; the new map already sends drivers around it.

|tone|PR|Why it was late|Under the plan|
|---|---|---|---|
|danger|[#103](https://github.com/acme/app/pull/103)|oven queue: bread and pastries together|On time|
||[#104](https://github.com/acme/app/pull/104)|driver sick|-|

### Open questions

1. Start with one store?

2. Is the Friday menu right?


<!-- page:3 -->

## How the numbers were made

Weeks start on Monday. (bar chart)
Target 12 · Budget 20
unit %

|category|Alpha|Beta|Gamma|
|---|---|---|---|
|On time|16|17|15|
|Late|6|3|8|

Inline chart summary

0% · 10%
9.2% of 130 total

Sources: draft, method notes.

### Patch and tasks

```
 export function bake() {
-  return pastries
+  return bread
 }
```

- [x] Write the morning schedule
- [~] Try one store
- [ ] Keep the Friday menu
- [-] Second oven


<!-- page:4 -->

Late batch (bar chart)
unit $…s

|category|Alpha|Beta|
|---|---|---|
|Cost|4|9|

On-time % (bar chart)
SLO 90

|category|Alpha|
|---|---|
|On time|80|
