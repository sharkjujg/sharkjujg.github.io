# Demon Gacha Values

Trade values for every Extreme Demon Gacha card at every grade, and a planner that finds your best next grading.

- **Trade values:** plain values, holo values and demand are read live from the
  [community value list](https://pinterittejeden-gif.github.io/EDG-value-list/). Grade values are calculated in `values.js`.
- **Grading:** import the file from demongacha.com (Settings, "Download my data"). It is read in your browser and never uploaded.

## How grade values work
Grading a card costs the card plus burned cards worth the same points. The base price makes the average result
worth what it cost:

    graded value = plain value x grade multiplier x min(1, (1 + burn cost / plain value) / average multiplier)

Then a feeling factor raises 7, 8, 9 and above all 10, and lowers 1, more so for cards in demand (`FEELING` in
`values.js`). It is a judgement based on how real graded cards sell, not measured from this game.

The average multiplier is 1.904, or 1.452 for Apex. Burn cost uses the cheapest tier's typical trade value per point.

No build step. Run the tests with `node --test test/site.test.js`.

Unofficial. Not affiliated with Extreme Demon Gacha, AREDL, RobTop Games or Geometry Dash.
