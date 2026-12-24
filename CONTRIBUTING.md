# Contributing to Folio

Thanks for helping improve Folio!

## Setup

Prerequisites:
- Node.js v20+
- TypeScript compiler (`tsc`) installed globally (`npm install -g typescript`)
- Chromium-based browser (Chrome, Edge, Brave, or Arc)

```bash
git clone https://github.com/Genith-Utkarsh/Folio.git
cd Folio
npm run typecheck
npm test
```

## Making Changes

1. Create a feature or fix branch from `main`.
2. Keep changes focused and ensure no third-party runtime dependencies are introduced unless necessary.
3. Run verification before opening a pull request:
   ```bash
   npm run typecheck && npm test
   ```
4. Reload the rebuilt `build/` folder in `chrome://extensions` and refresh `chatgpt.com` to test on a live conversation.

## Reporting ChatGPT DOM or Capture Issues

When filing a bug on [GitHub Issues](https://github.com/Genith-Utkarsh/Folio/issues), please include:
- Your browser name/version and chosen **Scroll Speed** (`Slow` / `Balanced` / `Fast`).
- Whether the issue occurs in **PDF**, **HTML**, **Markdown**, or during capture.
- If messages are missing or misclassified, click **Copy DOM Debug** in the in-page toolbar (if shown) and paste the JSON summary (review it first to remove anything private).

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](LICENSE).
