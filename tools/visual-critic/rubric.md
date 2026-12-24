# Visual review rubric

Review the PNGs at native size alongside `report.json`. Give each criterion one score from 0 to 10 across the set. Cite the filename and the visible evidence for each deduction. Use **N/A** when the shots or counters cannot establish a score. A still cannot establish frame rate or motion quality.

| # | Criterion | 10 | 0 |
| --- | --- | --- | --- |
| 1 | Controls and safe areas | Every control is distinct, reachable and clear of edges, cutouts and other controls. | Overlap or clipping blocks a primary action. |
| 2 | Hero posture and grounding | Weight, planted feet, terrain and contact shadow agree. | The hero floats, sinks or stands in an implausible pose. |
| 3 | Silhouette | Head, limbs, stance and opponent read against the background at phone scale. | Body outlines blend into scenery or each other. |
| 4 | Faction lighting and contrast | Stone, Tide, Flame and Gale are distinct by hue, value and emblem, even in shadow. | Lighting washes out identity and factions look interchangeable. |
| 5 | Phone HUD | Health, timer, labels and ability states read without zoom in both orientations. | Essential status or actions are illegible. |
| 6 | Draw calls and triangle budget | Both measured counts fit the comparable scene budget. | Either count reaches twice the budget or worse. |
| 7 | Textures and materials | Surfaces have appropriate detail, scale and light response. | Missing textures, severe stretching or flat shading dominate. |
| 8 | Camera and composition | Hero, objective and threats have space in frame. | Walls or cropping hide the subject or action. |
| 9 | Effects clarity | Effects show source, direction and impact while preserving combat cues. | Glare or particles obscure fighters, threats or HUD. |
| 10 | Polish and consistency | Spacing, typography, icons and art treatment agree across screens. | Broken assets, clashing styles or unfinished states dominate. |

For criterion 6 use the [city QA budgets](../../src/bases/city-expansion/city-qa-harness/config.ts) as a reference for city views. Phones allow 220 calls and 450,000 triangles, desktop 600 calls and 1,800,000 triangles. Use a matching approved baseline for other scenes. Leave missing counters unscored.

| Commit | Scores 1–5 | Scores 6–10 | Mean / 10 | Evidence and priority fix | Verdict |
| --- | --- | --- | --- | --- | --- |
| … | … | … | … | filename, location, impact | … |

**Pass** at a mean of at least 8/10 over scored criteria, with both controls and phone HUD at least 7 and no blocked primary action. Mark the review incomplete if a requested screen is missing or either required score is unavailable.
