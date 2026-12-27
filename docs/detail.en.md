# Zi Wei Dou Shu Workbench

Draw Zi Wei Dou Shu (Purple Star Astrology) charts inside DSH and ask a reader questions about them. After installing, restart DSH and open **Zi Wei Dou Shu** in the left sidebar.

Screenshots are in the [GitHub repository](https://github.com/NeoJubao/dsh-ziwei#readme).

## What it does

- **Charts** from solar or lunar birth dates: the twelve palaces, stars, transformations and patterns, plus decade, year, month and day periods.
- **Questions**: type a question and the reader answers for the period you are viewing. It also understands phrases such as "next month" or "next year".
- **Full report** in 14 parts that you can read while it is being written, then save as PDF or download as a web page.
- **Casting**: press and hold the instrument on the home screen for a quick Xiao Liu Ren reading of the current hour.
- **In conversations**: DSH agents can call `ziwei_paipan` to compute a chart instead of guessing one.

## Getting started

1. Open **Zi Wei Dou Shu** and answer the prompts for birth date, time, gender and birthplace.
2. To look around first, open the sample chart.
3. On the chart page, ask the reader a question or switch to **Report**.

Readings use the model you have already set up in DSH, so no extra API key is needed. You can pick another model where you type your question.

## How time is handled

- Entering a birth city or county in China corrects for true solar time. You can turn this off.
- China's daylight saving time from 1986 to 1991 can be corrected as well.
- Birthplaces and time zones outside China are not handled.

## Where your data goes

- Charts are computed on your computer. Your chart library and conversations stay in the local browser storage.
- Asking a question or writing a report sends the chart and birth data to the model provider you chose.
- **Check for updates** asks npm for the latest version once and sends no birth data.

## Please note

This is traditional culture, offered for reference. It is not science and does not replace medical, legal or investment advice.

This is a community plugin, not an official DeepSeek product. Please report problems on [GitHub Issues](https://github.com/NeoJubao/dsh-ziwei/issues). Changes in each version are in the [changelog](https://github.com/NeoJubao/dsh-ziwei/blob/main/CHANGELOG.md).
