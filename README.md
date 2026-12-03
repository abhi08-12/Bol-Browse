# Bol & Browse

Bol & Browse is a voice-controlled fashion storefront for Indian English, Hindi, and Hinglish. The local demo includes 20 products across T-shirts, shirts, kurtas, jeans, sneakers, hoodies, jackets, and bags.

## Run on Windows

Install Node.js 24 or newer, then double-click **start.bat**. The launcher installs missing dependencies, starts the server, and opens the shop in your default browser. Keep the launcher window open while you use the shop. Double-click **stop.bat** or press Ctrl+C in the server window to stop it.

To start the site from PowerShell instead, run:

```powershell
npm.cmd ci
npm.cmd start
```

Open [http://localhost:3000](http://localhost:3000). The app creates `data/bol-and-browse.sqlite` on first launch. The file stores the catalog, stock, bags, and demo orders. Demo checkout does not collect payment, names, or addresses.

## Use voice search

Open the localhost page, choose **English (India)**, **Hindi**, or **Hinglish**, and press **Tap to speak**. Allow the browser to use your microphone when it asks. Pause when you finish or press **Stop listening**. Recording stops after 10 seconds at the latest. Use **Edit search** next to the results to correct the transcript. From a product detail view, **Say a color or size** changes the selected variant when it’s in stock.

The local Whisper model processes recordings on this computer without an API key. The shop does not save the clips. On another computer, install an [FFmpeg build with the Whisper filter](https://ffmpeg.org/download.html#build-windows), add it to PATH, and run `npm.cmd run setup:voice` once before starting the shop. The script downloads and verifies the multilingual model, about 190 MB. [FFmpeg Whisper filter documentation](https://ffmpeg.org/ffmpeg-filters.html#whisper)

To use Sarvam instead, copy `.env.example` to `.env`, set `SARVAM_API_KEY`, and restart the server. That setting sends short microphone clips to Sarvam for transcription. If neither server-based engine is configured, compatible browsers can use their speech recognition in Indian English or Hindi. Typed search and filters are available in every mode. [Sarvam speech-to-text documentation](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/rest-api)

## Stock photos

The catalog photos and recolored variant previews are stored in `public/images/`. Swatches show the selected color on the card, in product details, and in the bag. Where a Pexels photo was used, the product detail links to the original and shows its license. The Black Fold Denim image is marked CC0 at its source. These images illustrate the demo catalog. [Pexels License](https://www.pexels.com/license/) · [Black Fold Denim source](https://www.pexels.com/photo/black-denim-jeans-on-white-panel-65676/)

## Example commands

You can type these in the search box or speak them. Use **What can I search?** beside the shop’s shortcuts for examples you can try.

- “Relaxed-fit cotton tees under ₹1,000.”
- “Women’s kurtas between ₹1,200 and ₹1,500.”
- “Black or white T-shirts, size M.”
- “Blue jeans W32, cheapest first.”
- “Show me black sneakers in UK size eight under two thousand rupees.”
- “Show all T-shirts for men.” Men and Women filters include unisex items. You can also select Unisex on its own.
- “Blue kurta dikhao, medium size, 1500 ke andar.”
- “काले जूते यूके साइज ८ दो हजार रुपये के अंदर दिखाओ।”
- “Grey hoodie dikhao, medium size, 1500 ke andar.”
- “Only blue,” “cheapest,” and “clear filters.”
- “Show my bag.” To say “add this,” first choose a product’s color and size or narrow the catalog to one matching variant.

## Verify

`npm.cmd test` covers the command parser, same-variant filters, SQLite restarts and checkout, microphone-denial handling, and speech API routing. Try the examples above using the microphone to check recognition on your device.
