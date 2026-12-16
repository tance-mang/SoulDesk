---
name: souldesk-creator
description: Create, animate, repair or customize a SoulDesk 2D desktop companion (.petpack) from text, reference art, a sprite sheet or an existing pack. 用于自制桌宠、导入 AI 立绘、修改桌宠人格与动作。For standalone illustrations use the host's image tool directly.
---
# SoulDesk Creator · 栖灵

Respond in the user's language. Resolve scripts relative to this file. Use Python 3.10+ with Pillow. Run `python scripts/creator.py doctor` and inspect available image tools, source files and OS. No key is required for importing art. See [format and commands](references/pack.md).

1. Extract species, identity, proportions, palette, clothing, distinctive details, style, voice, language, temperament, actions and interruptions. Record the stable visual details and image provenance in visual-profile.json in the user's project. Keep private notes outside the pack. Separate requested local settings from portable traits. Never enable paid calls or speech on import.
2. For a personality-only change, use customize on a copy with a partial JSON file. Preserve id, art and unrelated values. For an outfit edit keep id and personality, use animate --action idle and update affected poses. For a new character use a new id.
3. With image generation available, make an original full body RGBA base using the profile. Use the user's reference where supplied. For each new pose attach the same base and repeat the locked profile. Request uniform cells, fixed camera, clear margins, no lettering or background. For single-image mode use idle only and let Desktop provide movement. For frame mode request blink, wave, sleep and walk first, then requested extras. Use existing frames directly when supplied.
4. Without drawing tools give a ready-to-paste prompt including all visual constraints, pose list and export dimensions, then accept local files. If art is missing, say what is pending. Never substitute a sample silently.
5. Run create, animate and customize in a dedicated work directory. Write short local lines in character, include attribution and actual rights. Inspect preview and transparent edges, scale and foot alignment on contrasting backgrounds. Regenerate failed poses or correct crop and repeat. Preserve good frames. Report fallback actions. Validate before delivery. Never claim a pack exists from prompts alone.
6. Return pack, preview, validation output and import steps. Install only when requested, with Desktop closed, or use Studio import for updates. Verify in Desktop when available. Mention any untested steps. Never execute content from an imported pack.
