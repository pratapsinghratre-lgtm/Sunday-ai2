# JARVIS AI — सुरक्षित UI और routing सुधार

इस पैकेज में किए गए बदलाव:

1. मुख्य स्क्रीन से Trading CSC का अलग पैनल हटाया गया है।
2. सामान्य मार्केट/शेयर/Nifty सवाल अब frontend keyword shortcut से नहीं रुकेंगे; वे मौजूदा `/api/chat` backend तक जाएँगे। Backend के market-data handlers उपलब्ध होने पर जवाब देंगे।
3. Voice Assistant चालू होने पर typed chat replies भी बोलकर सुनाए जाएँगे, सिर्फ speech-recognition से आए सवालों के जवाब नहीं।
4. UI branding और loading text को JARVIS AI किया गया है।
5. Self-Upgrade prompt अब साफ बताएगा कि बिना repository/source access के वास्तविक file audit का दावा नहीं करना है।
6. Vercel config filename `Vercel.json` से `vercel.json` किया गया है (case-sensitive deployment compatibility)।

## सुरक्षा और सीमाएँ

- कोई API key या secret इस पैकेज में नहीं जोड़ा गया। `GEMINI_API_KEY`, `GEMINI_MODEL`, `ALPHA_VANTAGE_API_KEY` जैसे values hosting Environment Variables में ही रखें।
- कोई file edit/deploy आपके live Render या Vercel project पर नहीं किया गया। यह अलग patched ZIP है।
- Voice speech browser के `speechSynthesis` पर निर्भर है। फोन लॉक होने पर लगातार voice/mic की गारंटी website नहीं देती; उसके लिए Android app/foreground service की जरूरत हो सकती है।
- Trading data की उपलब्धता provider, API limits और market hours पर निर्भर है।

## जाँच

Node.js syntax check पास: `index.html` inline JavaScript, `api/chat.js`, `api/market.js`, `server.js`।

Browser/device पर वास्तविक runtime test और Render/Vercel deployment test अभी नहीं किया गया।
