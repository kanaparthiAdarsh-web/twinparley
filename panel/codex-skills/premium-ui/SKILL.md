---
name: premium-ui
description: Short rules for premium UI/UX. Use when designing, building, restyling or reviewing a website, landing page, dashboard, app screen, component, animation or scroll-driven 3D page.
license: MIT
---

# Premium UI

The person's brief, brand and existing design system win over every rule here. Keep features and facts; never invent claims, reviews or numbers: label samples.

## 1. Decide first (5 lines, before code)
- **Job:** who uses it, and the one thing they must do.
- **Kind:** *sell* (bold, one big idea) · *tool* (calm, dense, familiar; open on the work itself, no hero) · *read* (comfortable text) · *show* (the work leads).
- **World:** the real place or material this product belongs to. Take color, type, shapes and images from it.
- **Tokens:** 4-6 colors, 1-2 typefaces, one spacing scale, one radius scale.
- **One memorable thing,** built with real detail, depth and scale. On *sell* and *show* it owns about half the first screen, and a strong color field or image carries it. Everything else stays quiet. Quiet is not plain: a page of thin lines on pale grey is unfinished.
- **Headline** (*sell*): what this customer gets, in words only this product could use. Never just the category name.

If the plan would suit any other product, change it.

## 2. Do not ship the AI look
Unless the brief asks: purple-blue gradients, glow, gradient text, glass or blobs; cream + serif + terracotta; near-black + one neon accent; rows of three identical cards; any small label above a heading; monospace as decoration; everything boxed in hairlines; 01/02/03 without a real order; one word in italic or color; emoji as icons; badges and "→" everywhere; every section fading up; hype words.

## 3. Build
- **Space:** 4px grid. Gap between groups at least 2x the gap inside. Few alignment edges. Group with space, then surface, then lines.
- **Type:** body 16px+, line height 1.5, 60-75 characters wide; headings 1.1-1.25, slightly tight, `text-wrap: balance`. Clear size jumps, few weights. `tabular-nums` for changing or compared numbers.
- **Color:** one neutral ramp, one accent for the main action, status colors only for status. Text contrast 4.5:1, large text and control edges 3:1. Never color alone. Dark mode is designed, not inverted.
- **Surface:** inner radius = outer radius - padding. Borders for structure, soft layered shadow only for height. One icon set, one stroke.
- **Action:** one primary per view; repeated row actions stay quiet. Say what happens: "Save changes", then "Saved".
- **States:** hover, focus-visible, pressed, disabled, loading, empty, error, very long text. Errors sit by the field and say how to fix it. Undo or confirm before destroying.
- **Motion:** only to answer an action, show a change, or for one rare big moment. None on keyboard or constant actions. 100-250ms, dialogs up to 400ms, `cubic-bezier(.23,1,.32,1)`; `transform` and `opacity` only; start at scale .95, never 0; exit faster; interruptible.
- **Phone:** recompose, do not shrink. Targets 44px, inputs 16px, `100dvh`, safe areas, no sideways scroll, `min-width: 0` on text in flex.
- **Base:** real buttons, links and labels; keyboard works; alt text; image sizes set; reduced motion respected; hover effects only under `@media (hover: hover)`.

## 4. Scroll world (only when asked)
One fixed canvas or video, one camera path, native scroll as the timeline. Three to six stops, each with one message in real HTML text. Smooth the camera, not the scroll; it must work backwards. Load the first stop first, pause off screen, limit pixel ratio to 2. Phones get a lighter scene; reduced motion gets still images.

## 5. Look, then fix
Open it at 390px and 1440px and take screenshots. Ask: is the next step clear in 3 seconds? Does it look like this product only? What is the weakest part? Fix that, remove one decoration, test the main action by keyboard, look again. Say what you could not check.
