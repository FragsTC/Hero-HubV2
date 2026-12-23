# The shop on Home

Home on a computer opens with a walk-in shop: the storefront, the front office and five rooms. The cards sit below it. Phones and the Duo keep the cards only, and never download any of this.

## How it is put together

- `Shop.jsx`: the frame. Room name, status line, the room switch, and the walk between rooms. The outside shows once a day (`hq-shop-day` in localStorage); after that Home opens in the front office.
- `Office.jsx`, `Rooms.jsx`, `BreakRoom.jsx`: what is live in each room.
- `data.js`: one hook per room, reading the same data its own page uses. Each gives the sign over the door and the line under the room name.
- `model.js`: the rules (what goes on which shelf, whose locker, what a sign says). No DOM, so Node can test it.
- `images.js`: the pictures.

## Rules

- Everything is placed on a 1280 by 730 sheet (`box(x, y, w, h)`), so it stays on its sign at every window size.
- A picture never holds a number or a name. Signs and screens are blank in the picture and the words are real text on top.
- Something that changes in the scene (an open locker, a low shelf, an empty bay) is a second full picture, clipped to that one spot (`Over`).
- Nothing is made up. No supplies means bare shelves; two trucks means two trucks.
- Needs you and dispatch are not in the scene. Needs you has its own card.
- Money shows only to people who can see it on the Revenue card.
- No looping motion and no blur.

## The pictures

2560 by 1460 webp, rendered in Blender. `out` and `off` are the storefront and front office in D (day), E (evening) and R (rain). Files ending in `l` are tiny versions shown while the real one loads. `stock/` holds each kind of supply on every shelf spot, 0 full, 1 half, 2 low; drums come in one level because you can't see into one.

The scene files are kept in the project files under `shop-front-home/`, newest version last.
