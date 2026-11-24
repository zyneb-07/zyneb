# Documentation archive

Superseded documents live here. They are excluded from the registry and link
checks so they cannot contradict current guidance silently.

When archiving:

1. Move the file under `docs/archive/`.
2. Add a note at the top: `> Superseded by docs/<path> on YYYY-MM-DD.`
3. Remove its entry from `docs/docs-registry.json`.
4. Run `pnpm gov:docs`.

Nothing in this directory is authoritative. If a current document links here,
the link must say why.
