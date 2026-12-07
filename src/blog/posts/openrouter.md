---
title: "So, you want to attach a PDF on OpenRouter?"
subtitle: What happens to a PDF between your request and the model, measured in August on Qwen 3.8 and again in December on Qwen4
date: 2026-08-25
categories:
  - LLMs
  - Evals
  - PDF
description: >-
  I sent a scan, a résumé and a 13-page contract through every PDF path
  OpenRouter offers on Qwen4-35B-A3B. Two of eight hosts accept a raw PDF,
  and leaving out the engine made the contract 87 times more expensive
  than naming the free parser.
draft: false
math: false
figure: router
---

# So, you want to attach a PDF on OpenRouter?

OpenRouter's [PDF docs](https://openrouter.ai/docs/guides/overview/multimodal/pdfs) say you can send a PDF to any model. That's true in the sense that the request usually comes back with an answer. I wanted to know the rest: who actually reads the file, what that costs, and where it breaks.

So I took three documents and sent them through every path I could find:

- a [scanned poster](/static/images/udhr-1948.webp) of the Universal Declaration of Human Rights. One page, no text layer, only pixels.
- my [résumé](/static/cv.pdf). Four pages, born digital, with a clean text layer.
- a [13-page services contract](/static/openrouter-test-contract.pdf) I generated for the test. Also born digital, but its last page is an e-signature page with a round stamp, a QR code and an audit table, the kind of page a text extractor flattens.

Each request asked for a handful of fields as JSON, plus the number of pages the model saw, and I graded the answers against the documents. The page count turned out to be a useful check.

I first ran all of this in August 2026 on Qwen 3.8-27B. On December 7 I ran it again on [Qwen4-35B-A3B](https://openrouter.ai/qwen/qwen4-35b-a3b), a mixture-of-experts model with about 3B active parameters and a 1M-token context that had come out four days earlier. The numbers below are from December unless I say otherwise, and quite a lot changed in between:

- Two of the eight live hosts now accept a raw PDF, Venice and Alibaba. In August only Venice did.
- Venice changed how it reads PDFs. In August it could read the scan. Now it reads only the text layer, so the scan comes back empty.
- Leaving out the engine still runs Mistral's OCR, and on this much cheaper model the OCR fee is nearly the whole bill: 87 times what the free parser cost on the contract, up from 5.9 times in August.
- In August, Alibaba shrank large images before the model saw them. Now all eight hosts bill images exactly as the model's config predicts.
- Pinning a host while naming a parser used to flip between failing and working within a day. In December it worked every time.
- The size limits moved. In August a PDF stopped at about 36 MB whatever the engine; in December a 75 MB PDF went through Mistral OCR.

The whole December re-run, including a second pass to check the advice at the end, cost about 49 cents.

<!-- more -->

## The request

This is a complete call with the OpenAI SDK pointed at OpenRouter: one model, one PDF, nothing else.

```python
import base64, os
from openai import OpenAI

client = OpenAI(base_url="https://openrouter.ai/api/v1",
                api_key=os.environ["OPENROUTER_API_KEY"])

with open("poster.pdf", "rb") as f:
    pdf_b64 = base64.b64encode(f.read()).decode()

resp = client.chat.completions.create(
    model="qwen/qwen4-35b-a3b",
    messages=[{
        "role": "user",
        "content": [
            {"type": "text", "text": "Describe this document."},
            {"type": "file",
             "file": {"file_data": f"data:application/pdf;base64,{pdf_b64}"}},
        ],
    }],
    extra_headers={"X-OpenRouter-Metadata": "enabled"},
)
print(resp.choices[0].message.content)
```

Three settings decide what happens to that file, and the call above sets none of them:

1. **Which host serves it.** `qwen/qwen4-35b-a3b` is a name, not a server. On the day I tested, eleven endpoints from nine providers sat behind it. You can pin one by adding `"provider": {"only": ["venice"], "allow_fallbacks": False}` to `extra_body`.
2. **Who reads the PDF first.** OpenRouter can run a parser before the request reaches any host: `"plugins": [{"id": "file-parser", "pdf": {"engine": "..."}}]`. The engine is `native` (pass the file through), `cloudflare-ai` (free text extraction) or `mistral-ocr` (paid OCR).
3. **Whether you send a file at all.** You can render the pages to PNG yourself and send images instead.

I also left out the `filename` field that OpenRouter's examples include. The name can end up in the model's context, and in August that let the model guess answers from the name alone.[^api]

[^api]: The Responses API works the same way: the parts are `input_text` and `input_file`, and OpenRouter-only fields still go in `extra_body`. Apart from one example, I used Chat Completions below, because as of December it's the API where you can reuse a parse (see the end of the post).

The metadata header is optional, but I'd always send it. It adds an `openrouter_metadata` object to the response that says which host served the request, which hosts were tried before it, and whether a parser ran. I quote it a few times below.

## Which hosts take a PDF

The catalog tells you which hosts serve a model, with prices, context windows and uptime:

```python
import json, urllib.request

url = "https://openrouter.ai/api/v1/models/qwen/qwen4-35b-a3b/endpoints"
data = json.load(urllib.request.urlopen(url))["data"]

data["architecture"]["input_modalities"]  # ['text', 'image', 'video']
for ep in data["endpoints"]:
    print(ep["tag"], ep["quantization"], ep["context_length"], ep["pricing"]["prompt"])
```

What it can't tell you is which of those hosts accept a PDF. `input_modalities` belongs to the model, not to the endpoint, and for Qwen4 it doesn't include `file`. The catalog's modality filter reads the same field: [`?input_modalities=file`](https://openrouter.ai/models?input_modalities=file) matched 199 of 464 models on December 7, and Qwen4 wasn't one of them. Nothing on the endpoint rows mentions files either.

So I asked each host directly. I pinned it, set `engine: native`, turned off fallbacks, and sent the résumé:

| Host | Raw PDF | What came back |
| --- | :-: | --- |
| Venice | yes | 1,998 tokens, all four fields right |
| Alibaba | yes | 11,191 tokens, all four fields right |
| PrimeIntellect | no | `400 Invalid request.` |
| Chutes | no | `400 File content not currently supported` |
| Io Net | no | `400 Invalid request. Please check your input and try again.` |
| Makora | no | `400 Unsupported chat content part type: 'file'` |
| AkashML | no | the same message as Makora |
| Featherless | no | `400 The request was rejected as invalid.` |

A ninth provider, Morph, was listed with 0% uptime for the previous day. It answered the PDF with a 400 about the request body, and I left it out of everything else.

So two of the eight hosts take a PDF. In August, on Qwen 3.8, it was one of eight. The catalog still doesn't say which, and if you read "no file input" on the model page you'd never think to try. The two that do accept a PDF also read it in very different ways, which I'll come back to.

<div data-fig="pdf-endpoints"></div>

When a host refuses, the useful part of the error is buried. `error.message` only says "Provider returned error". The host's own words are one level down:

```python
err = resp_json.get("error") or {}
raw = (err.get("metadata") or {}).get("raw")
```

Since the figure shows quantization: Featherless was the only bf16 endpoint, Chutes and Makora serve fp4, and Alibaba doesn't say. The router doesn't prefer higher precision by itself. If it matters to you, filter for it with `"provider": {"quantizations": ["bf16"]}`.

## What happens when you don't name an engine

<div data-fig="pdf-engine"></div>

The docs describe the three engines roughly like this:[^docs]

- `native` sends the file to the host as it is. It only works if the host accepts file parts, and you pay for however many tokens the host decides the file is worth.
- `cloudflare-ai` converts the PDF to markdown with Cloudflare Workers AI, for free. It extracts the text layer and doesn't do OCR, so a scan comes back empty.
- `mistral-ocr` runs OCR, at $2 per 1,000 pages.

[^docs]: OpenRouter, [PDF Inputs](https://openrouter.ai/docs/guides/overview/multimodal/pdfs). The older engine name `pdf-text` now maps to `cloudflare-ai`.

If you don't name one, the docs say OpenRouter uses native when the model supports files and `mistral-ocr` otherwise. The word that matters there is "model". Qwen4's catalog entry doesn't list files, so every request I sent without an engine went through Mistral OCR, including requests pinned to Venice and Alibaba, the two hosts that could have read the file themselves.

Here is the metadata from the opening example with the scan attached, trimmed to the useful parts. I sent this one through the Responses API, which returns the same object:

```json
{
  "summary": "available=10, attempts=2, selected=Io Net",
  "attempts": [
    {"provider": "Venice", "status": 429},
    {"provider": "Io Net", "status": 200}
  ],
  "pipeline": [{
    "type": "plugin",
    "name": "file-parser",
    "summary": "Parsed 1 page via mistral-ocr",
    "data": {"engine": "mistral-ocr", "page_count": 1}
  }]
}
```

Venice was rate-limited, the router moved on to Io Net, and Mistral had read the page before either of them saw it. The answer was fine. The model even pointed out the OCR mistakes it was reading around, such as "NURSAL" where the poster says "WHEREAS".

The trouble is the price. On the 13-page contract, three runs each:

| Request | What ran | Average cost |
| --- | --- | --: |
| no `plugins` | mistral-ocr | $0.0263 |
| `"engine": "cloudflare-ai"` | cloudflare-ai | $0.0003 |

Leaving out one field cost 87 times as much. In August, on Qwen 3.8, the same comparison came out at 5.9 times. OCR didn't get more expensive; the model got cheaper. Most hosts charge $0.06 per million input tokens for Qwen4, against $0.35 to $0.48 for Qwen 3.8, so the model's share of each request shrank while OCR stayed at $0.002 a page. On the contract, OCR was $0.026 of a $0.0264 bill.

On a born-digital file the free parser also gave the better answer. Both paths got all seven contract fields right, but reading the OCR text, the model miscounted the pages. The metadata said Mistral had parsed 13 pages of the contract and 4 of the résumé, and the model reported 10 and 1. With `cloudflare-ai` it said 13 and 4.

## Same document, different bills

Here is every path on every document. "Fields" counts the requested fields the model got right, "pages" is the page count it reported, and "tokens" is the prompt as billed, including an instruction of 60 to 110 tokens. Native rows were pinned to the host named. Leaving out the engine ran `mistral-ocr` every time, with the same results, so it has no row of its own. Images were 100 dpi renders.

**The scan** (1 page, no text layer)

| Path | Fields | Tokens | Cost |
| --- | :-: | --: | --: |
| native, Venice | 0/4 | 83 | $0.00002 |
| native, Alibaba | 4/4 | 5,695 | $0.0004 |
| `cloudflare-ai` | 0/4 | 137 | $0.00005 |
| `mistral-ocr` | 4/4 | 2,491 | $0.0021 |
| page images | 4/4 | 10,250 | $0.0006 |

**The résumé** (4 pages, text layer)

| Path | Fields | Pages | Tokens | Cost |
| --- | :-: | :-: | --: | --: |
| native, Venice | 4/4 | 1 ✗ | 1,998 | $0.0001 |
| native, Alibaba | 4/4 | 4 | 11,191 | $0.0007 |
| `cloudflare-ai` | 4/4 | 4 | 2,419 | $0.0002 |
| `mistral-ocr` | 4/4 | 1 ✗ | 1,984 | $0.0081 |
| page images | 4/4 | 4 | 3,744 | $0.0002 |

**The contract** (13 pages, text layer, signature page)

| Path | Fields | Pages | Tokens | Cost |
| --- | :-: | :-: | --: | --: |
| native, Venice | 7/7 | 13 | 6,064 | $0.0003 |
| native, Alibaba | 7/7 | 13 | 35,507 | $0.0022 |
| `cloudflare-ai` | 7/7 | 13 | 6,356 | $0.0003 |
| `mistral-ocr` | 7/7 | 10 ✗ | 6,137 | $0.0263 |
| page images | 7/7 | 13 | 12,071 | $0.0008 |

A few things in these tables deserve a closer look.

**Venice and Alibaba both accept PDFs, but they do different things with them.** Venice extracts the text layer itself, at about 470 tokens a page, so it's cheap and fast on born-digital files and blind on scans. Alibaba looks at the pages, at about 2,750 tokens per Letter page, which is three times what the same page costs as a 100 dpi image. The contract's last page shows the difference. Venice described "a digital seal reading 'FIRMA ELECTRÓNICA AVANZADA · VERIFIED · SIGNED 28·10·2026'", which is text it found in the file. Alibaba described "a circular 'FIRMA ELECTRÓNICA AVANZADA' stamp". The stamp is round, and nothing in the text layer says so.

**Venice used to read the scan.** In August, pinned native on Venice billed this scan at 90 tokens one day and at 5,272 the next, and read it correctly on the second day. I couldn't explain the swing then. In December it billed 83 tokens and returned empty fields, and I now think the 90-token day was the same thing: Venice reading only the text layer, which a scan doesn't have. Either way, a host can change how it ingests files with no change on your side, and nothing in the response tells you.

**The free parser fails quietly on scans.** `cloudflare-ai` found no text in the poster, and the whole prompt came to 137 tokens. This time the model was honest about it: it returned empty fields and said the document "appears to be essentially empty". In August, when my requests still carried a filename, the model answered from the name instead: "The PDF content appears to be blank, but here is the JSON populated from known facts." Leave the filename out, and check for empty parses yourself.

**Prompt caching moves the meter too.** On hosts that cache, an identical second request costs less. Sending the 13 contract pages to Makora cost $0.00078 the first time and $0.00013 the second. If you compare costs across runs, compare first runs.

## Pinning a host and naming a parser

Parsing is supposed to happen before routing. In August, combining the two was unreliable: one morning, pinning a host while naming either parser returned a 400, because the raw file went to the pinned host and the parser never ran. By that evening the identical requests worked.

In December every combination I tried worked: `cloudflare-ai` pinned to Alibaba or to AkashML, and `mistral-ocr` pinned to Alibaba.

```python
extra_body = {
    "plugins": [{"id": "file-parser", "pdf": {"engine": "cloudflare-ai"}}],
    "provider": {"only": ["alibaba"], "allow_fallbacks": False},
}
# 200 and 2,419 prompt tokens: Alibaba got the parsed text, not the file
```

With `mistral-ocr` the metadata showed the parse. With `cloudflare-ai` it showed nothing, in this run or any other, but the token count gives it away: 2,419 prompt tokens, the same as the free parser's output on any host, against 11,191 when Alibaba reads the file itself. So when it matters, check both the `pipeline` field and the token count. It's also worth knowing what naming a parser means for a confidential document: the bytes go to Cloudflare or Mistral before any model host sees them. With `native` pinned to one host, they reach only that host.

One more setting can override all of this. OpenRouter workspaces can set a default PDF engine for every request, with an option called "Prevent overrides". My workspace had `native` locked that way, and every request with a PDF failed, even the ones that named another engine, until I turned the lock off:

```text
This workspace requires the "native" PDF engine, and qwen/qwen4-35b-a3b
doesn't accept file input. Use a model that accepts files.
```

If you see that message, the fix is in the workspace's plugin settings, not in your code.

## Sending pages as images

You can skip the file path entirely: render each page to PNG and send the pages as ordinary image parts.

```python
import pathlib, subprocess, tempfile

tmp = pathlib.Path(tempfile.mkdtemp())
subprocess.run(["pdftoppm", "-png", "-r", "100", "contract.pdf", str(tmp / "p")],
               check=True)

content = [{"type": "text", "text": PROMPT}]
for page in sorted(tmp.glob("p-*.png")):
    b64 = base64.b64encode(page.read_bytes()).decode()
    content.append({"type": "image_url",
                    "image_url": {"url": f"data:image/png;base64,{b64}"}})
```

There's no parser and no engine, so nobody else's extraction sits between the page and the model. Every host I tested accepts images. Images and Alibaba's native path were the only two that got every field and the page count right on all three documents, and images were the cheaper of the two. On the contract's signature page they also picked up the QR code, which the text-only paths never mentioned. The 13-page contract cost $0.0008 as images, about two and a half times the free parser, while the OCR default cost 34 times as much.

Hosts still differ here. Pinned, two of the eight refused the 13-page contract, and a third was unreliable:

- Venice accepts at most 3 images per request. Send more than 10 and its gateway says the limit is 10; send 4 to 10 and the server behind it says "At most 3 image(s) may be provided in one prompt."
- Io Net accepts at most 8 ("supports at most 8 multimodal inputs per request").
- Chutes took every synthetic image in the billing check further down, but real page renders were another matter. Three pinned requests with real pages and a real question ended after about three minutes with "The operation was aborted". The error code inside was 504 and the HTTP status was 200, so check the body and not only the status. An hour later the same pinned contract went through in 139 seconds with every field right, while three unpinned requests in that hour got a 504 from Chutes before the router moved on. The other hosts answered in 3 to 6 seconds.

Unpinned, you mostly don't see this, because the router tries the next host. For the contract, the metadata showed Venice 400, then Io Net 400, then Makora 200, and the answer came back in 7 seconds. When Chutes was tried first and returned its 504, the same request took 35 seconds. Either way the request succeeds, until you pin a provider for some unrelated reason and your 13-page document stops going through.

<div data-fig="pdf-router"></div>

## How a page becomes tokens

Images are the path I'd pick, so it helps to be able to price them before sending anything. The rules are in the model's `preprocessor_config.json` on Hugging Face, and Qwen4 uses the same values as Qwen 3.8:

```json
{
  "size": {"longest_edge": 16777216, "shortest_edge": 65536},
  "patch_size": 16,
  "temporal_patch_size": 2,
  "merge_size": 2,
  "processor_class": "Qwen4VLProcessor",
  "image_processor_type": "Qwen2VLImageProcessorFast"
}
```

The names in `size` are misleading. They aren't edge lengths but pixel areas: at least 65,536 px² (256²) and at most 16,777,216 px² (4096²). The vision encoder cuts the image into 16 px patches, and a 2×2 merge turns every four patches into one token, so each token covers a 32×32 px tile. The encoder itself is a 27-layer ViT with a hidden size of 1,152, and the merged tokens are projected into the language model's 2,048-wide embedding.

Before encoding, the processor rounds each side to a multiple of 32 and rescales the image if its area falls outside the budget. Here is that function, condensed from `transformers`:

```python
import math

FACTOR, MIN_PX, MAX_PX = 32, 65_536, 16_777_216

def smart_resize(h: int, w: int) -> tuple[int, int]:
    if max(h, w) / min(h, w) > 200:
        raise ValueError("aspect ratio > 200")
    hb, wb = round(h / FACTOR) * FACTOR, round(w / FACTOR) * FACTOR
    if hb * wb > MAX_PX:                     # too big: shrink, rounding down
        beta = math.sqrt(h * w / MAX_PX)
        hb = max(FACTOR, math.floor(h / beta / FACTOR) * FACTOR)
        wb = max(FACTOR, math.floor(w / beta / FACTOR) * FACTOR)
    elif hb * wb < MIN_PX:                   # too small: grow, rounding up
        beta = math.sqrt(MIN_PX / (h * w))
        hb = math.ceil(h * beta / FACTOR) * FACTOR
        wb = math.ceil(w * beta / FACTOR) * FACTOR
    return hb, wb

def visual_tokens(h: int, w: int) -> int:
    hb, wb = smart_resize(h, w)
    return (hb // FACTOR) * (wb // FACTOR)

visual_tokens(1100, 850)    # 918     Letter page at 100 dpi
visual_tokens(4653, 3596)   # 16,240  Letter page at 423 dpi
visual_tokens(6600, 5100)   # 16,240  600 dpi gets shrunk to the same size
```

Each image also bills two extra tokens for the markers around it, so a Letter page at 100 dpi costs 920.

<div data-fig="pdf-token-grid"></div>

| Render | Pixels | Per page | 100 pages | Pages in 1M |
| --- | --- | --: | --: | --: |
| 100 dpi | 850×1100 | 920 | 92,000 | about 1,100 |
| 150 dpi | 1275×1650 | 2,082 | 208,200 | about 500 |
| 300 dpi | 2550×3300 | 8,242 | 824,200 | about 125 |
| 423 dpi | 3596×4653 | 16,242 | 1,624,200 | about 65 |

Above 423 dpi a Letter page is over the budget and gets shrunk back, so you upload more pixels and pay for the same tokens. For A4 the ceiling is 416 dpi. The last column is only the model's limit. The router refuses more than 681 images per request on a 1M-token host, whatever their size, so the first row is really 681 (more on that below).

For body text, 100 dpi is plenty. At that resolution a page costs about twice its extracted text, 920 tokens against roughly 500, which on this model is a fraction of a cent for a whole contract.

## Checking the bill

A formula is only useful if the hosts bill by it. The check is a subtraction: send a two-character prompt with and without an image, and take the difference in `usage.prompt_tokens`.

```python
def billed_image_tokens(slug: str, png: bytes) -> int:
    base = prompt_tokens(slug, [{"type": "text", "text": "ok"}])
    with_img = prompt_tokens(slug, [{"type": "text", "text": "ok"},
                                    image_part(png)])
    return with_img - base
```

I ran it on all eight hosts with synthetic PNGs at seven sizes, from 425×550 up to 5100×6600, one of them the size of the scan's 100 dpi render. Every host billed exactly the prediction plus two, at every size. Quantization made no difference either: the bf16 host billed the same as the fp4 and fp8 ones, because the resizing happens before the weights are involved.

<div data-fig="pdf-bill-audit"></div>

That wasn't the case in August. On Qwen 3.8, Alibaba billed 2,510 tokens for an image the other seven hosts billed at 16,242. Working backwards from the number, it was capping images at 2,621,440 px², about 165 dpi for a Letter page, and shrinking anything larger without saying so. The bill looked smaller and the model saw less than you sent. In December Alibaba billed the full 16,242 like everyone else.

## Size and count limits

The docs don't list any of these. They mention that oversized requests fail with a 413 and stop there.[^files] So I made the payloads bigger until something broke.

[^files]: OpenRouter also has a separate Files API with a 100 MB cap. Everything here uses the inline `file_data` path.

**File size.** These were valid one-page PDFs, padded with random bytes to exact sizes.

| Path | Result |
| --- | --- |
| `cloudflare-ai` | 5 MiB: 5,240,002 bytes worked, and 5,245,002 failed with "The file exceeds the maximum size supported by the file parser." |
| `mistral-ocr` | 32, 40, 50, 64 and 75 MB all worked. 75 MB took 57 seconds. |
| native, Venice | 32 MB failed with `413 Request Entity Too Large`. |
| native, Alibaba | 32 MB failed with "A Timeout Occurred" after 135 seconds. |
| page images | 49.6 MB in one request worked. 59.6 MB failed with "Downloaded image content cannot exceed 30MB". |

Both of the walls I hit in August have moved. Then, a request body topped out around 50 MiB, which put the limit at about 36 MB of PDF for any engine. Now a 75 MB PDF, which is 100 MB once base64-encoded, goes through. Images used to stop at 30 MB in total; now 49.6 MB works, even though the error you get past the new limit still says 30MB. One limit went the other way: in August Venice read a 32 MB PDF natively, slowly (317 seconds), and now it refuses one.

**Attachment count.** These were tiny one-page PDFs, each with a different secret word, and a question asking for all of the words.

| Path | Result |
| --- | --- |
| `cloudflare-ai` | 25 files. With 26, 30 or 40 the model found exactly 25 words, the token count stayed flat, and the response was an ordinary 200. |
| `mistral-ocr` | 40 of 40, for $0.08 |
| no engine | 30 of 30, for $0.06, since that is Mistral OCR |
| native, Venice | 5. The sixth file gets "At most, 5 file(s)". |
| native, Alibaba | 20 of 20. I didn't try more. |

The `cloudflare-ai` row is the one to remember. Files after the 25th disappear and nothing in the response says so. It did the same in August.

**Image count.** These were 64×64 test images, searching for the largest count each host accepted in one request.

| Host | Most images | What stopped it |
| --- | --: | --- |
| PrimeIntellect | 681 | the router's estimate, explained below |
| Makora | 681 | the same |
| AkashML | 681 | the same |
| Chutes | 480 | 496 and 512 timed out, so this looks like a time limit, not a count |
| Alibaba | 250 | "Exceeded limit on max number of data-uri items : 250" |
| Featherless | 143 | from 144 up it answered "produced no output" |
| Io Net | 8 | "supports at most 8 multimodal inputs per request" |
| Venice | 3 | "At most 3 image(s) may be provided in one prompt" |

The 681 comes from the router, not from the hosts, and unpinned requests stopped at the same number. Before sending a request, OpenRouter estimates its size by counting 1,536 tokens per image, whatever the image's real size. At 682 images that estimate passes the 1,048,576-token context ("1047552 of image input"), and the request is refused, although 682 of these images would really cost about 45,000 tokens. For real pages at 100 dpi, which cost 920 tokens each, the estimate is only 1.7 times too high, but it's why a long document can be refused for its context length when it would have fit.

## The contract, five ways

Here is the contract as a race. Each lane moves at its measured latency, and when a lane finishes, a bar shows what it cost, scaled to the most expensive lane.

<div data-fig="pdf-cost-race"></div>

| Path | Latency | Cost | Pages |
| --- | --: | --: | :-: |
| native, Venice | 3.2 s | $0.0003 | 13 |
| native, Alibaba | 16.1 s | $0.0022 | 13 |
| page images | 2.9 to 10.7 s | $0.0008 | 13 |
| `cloudflare-ai` | 2.3 to 3.0 s | $0.0003 | 13 |
| `mistral-ocr` | 4.4 to 6.1 s | $0.0263 | 10 |

Everything was faster than in August, when OCR took 45 seconds and the free parser 38. All five paths got the seven fields right, so the differences are at the edges. OCR miscounted the pages and cost 87 times as much as the free parser. On the signature page, the two paths that read only text, Venice and the free parser, never mentioned the QR code, while OCR, images and Alibaba all did. Only Alibaba described the stamp as round.

### Reusing a parse

If you do use a parser, keep what it hands back. On Chat Completions, a parsed response carries an `annotations` field on the assistant message, with a hash of the file and the parsed content. Send it back with the next turn and OpenRouter skips the parse:

```python
OCR = {"plugins": [{"id": "file-parser", "pdf": {"engine": "mistral-ocr"}}]}

first = client.chat.completions.create(
    model="qwen/qwen4-35b-a3b", messages=[user_turn], extra_body=OCR)
msg = first.choices[0].message.to_dict()  # model_dump() would add "url_citation": None

followup = client.chat.completions.create(
    model="qwen/qwen4-35b-a3b", extra_body=OCR,
    messages=[
        user_turn,  # the same text and file as before
        {"role": "assistant", "content": msg["content"],
         "annotations": msg["annotations"]},
        {"role": "user", "content": "Now list the termination rights, one per line."},
    ])
```

The first request on the contract cost $0.026, almost all of it OCR. The follow-up, with the whole contract still attached, cost $0.00013 on Io Net and, in a second run, $0.00044 on Alibaba. The metadata showed no parse either time. On the Responses API the annotations list came back empty, so there was nothing to reuse.

## Try it yourself

<div data-fig="pdf-model-lab"></div>

The lab puts the measurements together. Pick a route, an engine and a kind of document, and it resolves the request pinned to each of the eight hosts, using the numbers in this post. The opening view sends the 13-page contract as images: Venice and Io Net refuse it, and Chutes shows the 504 it returned on six of my seven requests with real pages. Switch to the 3-page preset and only Chutes is left. Send a scan natively and Venice and Alibaba split. Drop the engine and every host lands on the OCR bill.

## What I'd do

1. **Always name the engine.** Use `cloudflare-ai` for born-digital PDFs, keeping each file under 5 MiB and each request to 25 files or fewer. Use `mistral-ocr` only for scans. Leaving the engine out runs OCR on every page, at $0.002 a page.
2. **For anything that matters, send page images at 100 dpi.** Every host accepts them, they read both the scan and the signature page, and the 13-page contract cost $0.0008. If you pin a host, check its image limit first (Venice 3, Io Net 8, Alibaba 250), and avoid Chutes, which failed six of my seven requests with real pages. Unpinned, the router finds a host that takes them, though the retries can add half a minute.
3. **If you want native PDF input, pin the host.** Venice reads only the text layer, and Alibaba reads the pages, at about three times the tokens of images. Unpinned, all five of my native requests were refused by Chutes and then answered by Venice, so the scan came back empty. If you want Alibaba's reading, pin it with `"only": ["alibaba"]`.
4. **Send the metadata header and read it.** `attempts` shows which hosts refused you, and `pipeline` shows whether a parser ran and how many pages it charged for. The free parser never showed up there in my runs, so check `usage.prompt_tokens` and `usage.cost` too.
5. **Reuse parses.** Send the annotations back with the next turn, on Chat Completions.

One model name in front of many hosts is convenient while the hosts behave the same, and with files they don't. What you get depends on the model's catalog entry, the router's defaults, the parser, and each host's own serving setup, and no single page documents all four. Between August and December, which hosts take a PDF, how Venice reads one, how Alibaba bills images and three of the size limits all changed, and in a single afternoon Chutes both timed out on page images and answered them. If PDFs matter to your application, measure again before you trust any of these numbers, mine included.

_Measured on December 7, 2026 against `qwen/qwen4-35b-a3b` (deployment `qwen4-35b-a3b-20261203`) through OpenRouter's Chat Completions API, with the metadata header on, temperature 0, reasoning off, and no `filename` on any file part. The August figures are from August 24 and 25 on `qwen/qwen3.8-27b`. Prices and host lists change every week._
