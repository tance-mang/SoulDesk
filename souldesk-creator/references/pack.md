# Petpack 1 · CLI

Start SoulDesk Native once before CLI installation. On Windows, install and list use %LOCALAPPDATA%/SoulDeskNative/pets when the Native settings file exists. Otherwise they use the original Qt directory. Close the app before installing. Use Studio for conflicts.
Run from the skill directory. All successful commands emit JSON. Errors exit nonzero. Retain intermediate packs to resume.
```
python -m pip install Pillow
python scripts/creator.py create idle.png --pet Nova -o nova.petpack
python scripts/creator.py animate nova.petpack strip.png --action walk --cols 4 --rows 1
python scripts/creator.py customize nova.petpack --settings settings.json -o tuned.petpack
python scripts/creator.py validate tuned.petpack
python scripts/creator.py preview tuned.petpack -o review.gif
python scripts/creator.py install tuned.petpack
python scripts/creator.py list
```
Example settings.json
```json
{"gentle":70,"active":20,"logic":95,"talk":0,"persona":"Brief, thoughtful answers.","lines":["One thing at a time."],"source":"My own illustration"}
```
talk 0 suppresses unsolicited messages. Voice and proactive network access are local settings. Use import as alias for create. PNG, JPEG, GIF, WebP and Pillow-readable formats supported. Corners are flood-filled for opaque images, so supply clean solid backgrounds or remove complex backgrounds with an image tool. normalize IMAGE -o idle-000.png standardizes one frame. animate replaces a track with ordered files or a grid read row by row. export PACK -o COPY.petpack preserves identity. pack DIRECTORY -o OUT.petpack reads manifest.json and PNG files. repair DIRECTORY -o OUT.petpack re-normalizes these images. doctor lists actions.

ZIP at root with manifest.json and up to 128 transparent RGBA 512×512 PNGs, total images ≤48 MB. Name frames action-000.png upwards without gaps. Center horizontally with baseline near y=504. idle required. Missing actions use idle. No links, subfolders, executable files or additional fields. See make() and validate() in ../scripts/creator.py for exact required fields, types and bounds. schemaVersion 1, lowercase id starting with a letter, fps 1–24, seven traits 0–100. Keep the same id for updates. No credentials, memories or chat data in any public text or image.
