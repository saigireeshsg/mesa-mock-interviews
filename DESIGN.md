# Design rules

One font (Inter), neutral off-white and ink, one lime accent (`--hi`) for highlights and fit tags. No serif, no italics.

| Element | Rule |
|---|---|
| Controls (buttons, inputs, selects, tabs) | Height 32 (`sm`), 40 (default), 48 (`lg`). Radius 10px. |
| Buttons | `btn` primary (ink). `btn secondary` bordered white. `btn ghost` text only. `btn danger`. One primary per screen area. |
| Tabs | `.tabs > .tab`, 40px, underline on the active tab, optional count `.n`. Tabs are links (`?tab=`), so they work without JS. |
| Avatars | `<Avatar>`: photo or initials on lime. xs 28 (tables), sm 36 (sidebar), md 56 (cards), lg 96 (profile header). |
| Cards | Radius 14px, 1px `--line` border, soft shadow, 18–22px padding. |
| Tags | `.tag` neutral 24px pill; `.tag fit` lime for company/role fit; `.badge <status>` for status only. |
| Copy | Plain, short, sentence case. Say what the thing does. |
