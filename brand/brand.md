# Mobile Signal Map: the brand on one page

**The idea.** The mark says the name. It is a folded map, with the four signal bars of every phone and the pin of a place cut out of it, in one solid shape. Each bar leans with the fold it lies on, so the bars are printed on the paper and do not stand in front of it. Somebody who has never heard of us should be able to say: a map of signal.

**Colour is data.** Green, blue, violet and the grey of the land belong to the map. Everything else, the mark too, is ink on white. So the brand never looks like one of the networks it shows.

## The mark

| Use | File in `brand/` |
|---|---|
| Header, website, print | `logo/lockup.svg`, in the Philippines `logo/lockup-philippines.svg`, in narrow places `logo/lockup-two-lines.svg`. While the map of the website shows the world, "World" stands under the name |
| Where the name is already there | `logo/mark.svg`, for 16 pixels `logo/mark-16px.svg` |
| On dark, or in one colour | the same names with `-white` or `-black` |
| App, and the website on a home screen | `icon/app-icon-192.png`, `icon/app-icon-512.png`, `icon/app-icon-maskable-512.png` where the phone cuts it round, `icon/apple-touch-icon.png`, `icon/android-background.svg` + `-foreground` + `-monochrome` |
| Browser tab | `icon/favicon.svg`, `icon/favicon-32.png` |
| Facebook and Messenger | `ookla/world.png` for the front page and `ookla/share.png` for that of the Philippines, both with Ookla's credit |
| README and `docs/data.md` | `readme-header.webp`, and with Ookla's credit the moving pictures `ookla/readme-tour.webp` and `ookla/readme-tour-phone.webp`, their still ones, and `ookla/world-with-key.webp` |
| The settings of the repository on GitHub, *Social preview* | `ookla/repository.png`, with Ookla's credit |

`tools/pictures/brand.js` draws all of these but the last three rows, which come from `tools/pictures/share.js` and `tools/pictures/tour.js`. Change the drawing there, never in a file. `node tools/pictures/sheet.js` then puts all of it on one sheet, in every size, to look at.

Leave a quarter of its height free on every side. Not smaller than 16 pixels, with the name not smaller than 20. At 16 pixels use the small drawing, never the large one made smaller. Do not turn it, colour it, outline it, change the number of bars, or put it on a photo or on the coloured map. A new country gets its name under ours, as "Philippines" has it.

A small piece of town explains the map: a green reach is signal, blue squares are speed, violet ones speed at home and on other Wi-Fi, small dots mean that mobile internet works on some network, and plain grey is "we do not know". While the map loads, the bars of the mark fill up one after another. An open place has its name on a small plate of ink with the pin under it, so that one can read it on every colour.

## The marks of the levels

What people and phones report has four levels, and each has a mark in `levels/`: a cross for no signal, the receiver of a phone for only calls and texts, a disc filled to the half for weak, and a disc with a tick for good. They are ink, like the words that always stand next to them, and their outlines are so different that nobody needs a colour. The website and the app use the same drawings, from 16 pixels up. An answer between the levels, such as "Not the same for everyone", has only words.

## Colours, type, space

All values are in `site/css/tokens.css`. The tests check that colour-blind people can tell them apart, and `node tools/pictures/colours.js` prints how well.

| | |
|---|---|
| Page | ink `#17212a`, second words `#55626d`, lines `#dfe4e8`, white |
| Signal, estimated | 4G likely `#8ed1a9`, good signal likely `#1d7f5c` |
| Speed, measured on mobile internet | `#add2ee` `#75b0dc` `#3e8bc6` `#1b63ae` `#0a3a80` |
| Speed, measured at home and on other Wi-Fi | `#d3bdf2` `#b090e2` `#8a62cc` `#6138a6` `#351769` |
| Mobile internet works, network not known | dots `#6d7a85` on the grey |
| Not known | `#e8eaec` |

Signal has soft round edges, speed has squares, and what works on an unknown network has only dots. So nobody needs the colour to tell them apart. The same shade of blue and violet means another speed, so the two are never on the map together. The map of the world has the same five blues for higher speeds than the map of the Philippines, so the key always says the numbers. Another network gets the same greens: it is the same question. 5G has no estimate, so it never gets a colour on the map: what we know about it stands in words, at the place.

The app has the same colours by day. In the dark it has its own, because the website has no dark look: page `#17212a`, land `#2b3843`, words white, second words `#b3bdc4`, edges `#6d7a85`, lines `#33414d`.

Public Sans everywhere, also on the map (SIL Open Font License). 26 bold for a place or a title, 17 for an answer, 15 for reading, 13 for notes, 12 for the steps of a key. Space goes 4, 8, 12, 16, 24, 32. Corners are 3, 8 and 16: samples, cards, sheets. One shadow for what lies on the map, a deeper one for the introduction.

## How we speak

Short, plain, true, for somebody on a cheap phone. First the answer, then in small grey words where it comes from. Networks come in alphabetical order. We never rank them.

Four kinds of words, never mixed:

- What people measured: "130 Mbps", "a phone showed 5G here in May 2022", "mobile internet works here". A phone that shows 5G need not be connected to it, so we do not say that it used it.
- What we estimate: "estimated", "likely".
- What a network says about itself: "it says", "its list names", with the month and a link.
- What people and phones reported to us, when reports are open: "9 of 12 phones", with the month.

Outside of the Philippines the map draws no borders, and names no countries, regions, islands and seas. A town stands there with its country in words, or with its name alone at a disputed place.

A place always has the same order: what was reported, when there is something, then signal, mobile speed, 5G, speed at home and on other Wi-Fi, home internet companies. So the number that people measured comes before what the networks say. "About this map" has the same order.

| Right | Wrong | Why |
|---|---|---|
| Good signal likely | This network is the best here! | It is an estimate, and we do not rank. |
| We do not know. There may be signal. | No signal. Dead zone. | A gap in the records says nothing about the signal. |
| We do not know yet | No 5G | Nobody told us. That is all we know. |
| Ookla gives out no speed tests from here any more. | Too few speed tests here | People there may test as much as before. We only do not get to see it. |
| In this country a war is fought, or masts are targets. So we show no networks. That is our own judgement and says nothing about the signal. | There is a war here | We do not know what happens in somebody's town. And it is our choice, so we say so. |
| Smart does not let us use its list. | Smart: nothing found | An empty row must not look like the network's fault. |
| 974 tests in and around Sambag I, all networks | Globe: 110 Mbps | The tests do not say which network or company it was. |
| The map did not load. You can still search a place. | Oops! Something went wrong. | Say what happened and what still works. |

## Credits that travel with the pictures

Share pictures, and all pictures of the documents but the header of the README: Speedtest by Ookla, CC BY-NC-SA 4.0, full text in `ookla/CREDIT.txt`. Shape of the country in all pictures of the Philippines: NAMRIA and PSA through OCHA, CC BY 3.0 IGO.
