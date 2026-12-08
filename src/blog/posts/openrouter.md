---
title: "Open-weight models don't read PDFs. Their providers do, differently"
subtitle: What happens to a PDF between your request and the model, measured on the nine providers of one open-weight model
date: 2026-12-07
aliases:
  - /blog/2026/08/25/so-you-want-to-attach-a-pdf-on-openrouter/
  - /blog/2026/12/07/so-you-want-to-attach-a-pdf-on-openrouter-using-qwen4/
  - /blog/2026/12/07/so-you-want-to-attach-a-pdf-to-openrouter-using-qwen4/
categories:
  - LLMs
  - Evals
  - PDF
description: >-
  On OpenRouter, an open-weight model sees a PDF only after something
  converts it: OpenRouter's parser by default, or the provider if you ask,
  and the catalog can't tell you which providers take PDFs. With
  Qwen4-35B-A3B as the case study, two of its nine providers accepted a raw
  PDF and read it differently. Leave out the engine and OpenRouter runs OCR
  first, even on a request pinned to one of those two: pinned to Venice, a
  four-page résumé cost 81 times what Venice charged to read it itself.
draft: false
math: false
figure: router
---

# Open-weight models don't read PDFs. Their providers do, differently

What a model sees of a PDF depends on who converts the file. With an open-weight model on OpenRouter, that's OpenRouter's parser by default, or the provider serving the request if you ask for it, and OpenRouter's catalog can't tell you which providers take a PDF at all. Anthropic and Google document PDF input as part of their own APIs, and Alibaba does the same for its Qwen models. But an open-weight model is also sold by many other providers, all serving the same weights, and each one handles a PDF its own way, or not at all.

OpenRouter's [PDF docs](https://openrouter.ai/docs/guides/overview/multimodal/pdfs) say you can send a PDF to any model, and the request usually does come back with an answer. But what the model saw on the way depends on the provider and on the mode the request went through. I wanted to know the rest: who actually reads the file, what that costs, and where it breaks.

[Qwen4-35B-A3B](https://openrouter.ai/qwen/qwen4-35b-a3b) is the case study here, not the subject. It's a mixture-of-experts model with about 3B active parameters and a 1M-token context, and it had come out on December 4, three days before I ran these tests on December 7, 2026. Behind its one name sat eleven endpoints from nine providers, and I sent a PDF to each of the nine.

I took three documents and sent them through every path I could find:

- a [scanned poster](/static/images/udhr-1948.webp) of the Universal Declaration of Human Rights. One page, no text layer, only pixels. The link goes to a smaller image of it, not to the PDF I sent.
- my [résumé](/static/openrouter-test-resume.pdf). Four pages, born digital, with a clean text layer.
- a [13-page services contract](/static/openrouter-test-contract.pdf) I generated for the test. Also born digital, but its last page is an e-signature page with a round stamp, a QR code and an audit table, the kind of page a text extractor flattens.

Each request asked for a handful of fields as JSON, plus the number of pages the model saw, and I graded the answers against the documents. The page count turned out to be a useful check.

The scan shows what's at stake. Pinned to Venice with the `native` engine, it came back with every field empty, for $0.00002. Sent with no engine named and no provider pinned, it went to Venice as well, and every field came back right, for $0.0021: OpenRouter had run OCR on the file before Venice saw it. Alibaba, given the same file, read it itself for $0.0004. Same provider, same file, opposite answers and a bill more than a hundred times higher, all decided by one field that the request below leaves out.

The short version:

- OpenRouter decides first, before any provider sees the file. Unless you name an engine, it picks one from the model's catalog entry, not from what the provider can do. Qwen4's entry doesn't list files, so leaving out the engine runs Mistral's OCR even on a request pinned to a provider that reads PDFs. Pinned to Venice, that made the four-page résumé cost 81 times what Venice charged to read it itself.
- The provider gets the file only if you name the `native` engine, and two of the nine accepted it, Venice and Alibaba. Nothing in the catalog says which, though both say so in their own docs.
- Those two read it differently. Venice takes only the text layer, so a scan comes back empty, while Alibaba looks at the pages.
- Each mode fails in its own way, and some fail quietly. The free parser reads only the last 25 files in a request and drops the rest, and the response is an ordinary 200.
- Page images skip the PDF handling altogether. They got every field right on all three documents, and the page count right on the résumé and the contract. Every provider that was up billed them by the same formula, one you can work out before you send anything, though Venice takes only 3 images at a time and Io Net 8.

The whole run cost about 51 cents. That includes two re-checks: a second pass of 36 requests on the advice at the end, and a third, the next day, that sent the contract again through the Responses API the examples use. Both are under the advice.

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

resp = client.responses.create(
    model="qwen/qwen4-35b-a3b",
    input=[{
        "type": "message",
        "role": "user",
        "content": [
            {"type": "input_text", "text": "Describe this document."},
            {"type": "input_file",
             "file_data": f"data:application/pdf;base64,{pdf_b64}"},
        ],
    }],
    extra_headers={"X-OpenRouter-Metadata": "enabled"},
)
print(resp.output_text)
```

Three settings decide what happens to that file, and the call above sets none of them:

1. **Which provider serves it.** `qwen/qwen4-35b-a3b` is a name, not a server. On the day I tested, eleven endpoints from nine providers sat behind it. You can pin one by adding `"provider": {"only": ["venice"], "allow_fallbacks": False}` to `extra_body`.
2. **Who reads the PDF first.** OpenRouter can run a parser before the request reaches any provider: `"plugins": [{"id": "file-parser", "pdf": {"engine": "..."}}]`. The engine is `native` (hand the file to the provider), `cloudflare-ai` (free text extraction) or `mistral-ocr` (paid OCR).
3. **Whether you send a file at all.** You can render the pages to PNG yourself and send one image part per page instead. The parser only acts on file parts, so with images there's no engine to pick, and nothing reads the page before the model does.

I also left out the `filename` field that OpenRouter's examples include. The name can end up in the model's context, and a model that can't read the file may answer from the name instead.

The call uses OpenRouter's Responses API, as its PDF docs do, and so does every example below. These are the three kinds of part it takes that matter here. The OpenRouter-only fields, `provider` and `plugins`, go in `extra_body`:

```python
pdf = f"data:application/pdf;base64,{pdf_b64}"
png = f"data:image/png;base64,{png_b64}"

{"type": "input_text", "text": "Describe this document."}
{"type": "input_file", "file_data": pdf}
{"type": "input_image", "image_url": png, "detail": "auto"}
```

OpenRouter's Responses API is stateless, unlike OpenAI's: it rejects `store: true` and `previous_response_id`. A follow-up question sends the whole conversation again, PDF included, and a parser parses it again. I come back to what that costs at the end.

The metadata header is optional, but I'd always send it. It adds an `openrouter_metadata` object to the response that says which provider served the request, which providers were tried before it, and whether a parser ran. I quote it a few times below.

## What "native PDF support" means

"Supports PDF" sounds like one feature. Here is the scan, the document with no text layer, sent five ways, one request each:

| Path | Fields | Tokens | Cost |
| --- | :-: | --: | --: |
| native, Venice | 0/4 | 83 | $0.00002 |
| `cloudflare-ai` | 0/4 | 137 | $0.00005 |
| `mistral-ocr` | 4/4 | 2,491 | $0.0022 |
| native, Alibaba | 4/4 | 5,695 | $0.0004 |
| page images | 4/4 | 10,250 | $0.0006 |

Two paths found nothing, and three read every field. What decides it is who converts the file, and what that leaves the model. There are at least five outcomes, and each one leaves the model with something different, or with nothing:

- **The model's own lab converts it.** Anthropic's [PDF support docs](https://platform.claude.com/docs/en/build-with-claude/pdf-support) say Claude's API turns each page into an image and sends the page's extracted text alongside it. Google's [document understanding docs](https://aistudio.google.com/docs/document-processing) describe the same for Gemini: pages rendered as images, with the embedded text extracted alongside them. It's a documented feature of the lab's own API. I didn't test either one.
- **OpenRouter parses it first.** `cloudflare-ai` extracts the text layer for free, so the scan came to 137 tokens of nothing. `mistral-ocr` runs OCR, and the docs say it also passes the model up to 8 images it extracts from the file. Either way the parse happens before the request reaches any provider. Mistral is the default whenever the model's catalog entry doesn't list file input, as Qwen4's doesn't, whatever the provider could have done.
- **The provider extracts the text layer.** With the `native` engine, the file goes to the provider instead. [Venice's docs](https://docs.venice.ai/guides/features/file-inputs) say it turns every file into text before the model sees it, whatever the model, so the scan came back empty.
- **The provider reads the pages.** [Alibaba's docs](https://www.alibabacloud.com/help/en/model-studio/pdf-understanding) say it extracts the text and the images from a PDF, and they list the models it does this for, Qwen4-35B-A3B among them. It read the scan, and on the contract it billed about 2,750 tokens per Letter page, nearly six times Venice's count for the same pages, so it sees more than the text. Alibaba also makes Qwen, so for this model that's the first outcome again, offered by one of its nine providers.
- **The provider refuses the file.** Six of the nine answered with a 400. The ninth, Morph, was down all day.

Then there's the path that skips all five: you convert the pages yourself and send images. No parser runs, and the provider hands the pixels to the model's vision encoder, as it would a photo.

| Who converts the file | What the model sees | A scanned page |
| --- | --- | --- |
| Claude and Gemini APIs | page images and their text, per the docs | not tested |
| `cloudflare-ai` | extracted text | empty |
| `mistral-ocr` | OCR text, and up to 8 of the file's images, per the docs | read |
| Venice | the text layer | empty |
| Alibaba | text and images, per its docs | read |
| The other six providers | nothing, a 400 | refused |
| You, before sending | the page images you rendered | read |

So "supports PDF" tells you nothing about what the model actually sees. That's why the rest of this post measures it.

## Which providers take a PDF

The catalog tells you which providers serve a model, with prices, context windows and uptime:

```python
import json, urllib.request

url = "https://openrouter.ai/api/v1/models/qwen/qwen4-35b-a3b/endpoints"
data = json.load(urllib.request.urlopen(url))["data"]

data["architecture"]["input_modalities"]  # ['text', 'image', 'video']
for ep in data["endpoints"]:
    print(ep["tag"], ep["quantization"], ep["context_length"], ep["pricing"]["prompt"])
```

What it can't tell you is which of those providers accept a PDF. `input_modalities` belongs to the model, not to the endpoint, and for Qwen4 it doesn't include `file`. The catalog's modality filter reads the same field: [`?input_modalities=file`](https://openrouter.ai/models?input_modalities=file) matched 199 of 464 models on December 7, and Qwen4 wasn't one of them. Nothing on the endpoint rows mentions files either.

The gap isn't specific to Qwen4. The model list at `https://openrouter.ai/api/v1/models` carries the same field for every model, and the endpoints call above counts who serves it. Neither needs a key. Here is what they said on December 7, 2026, for a few well-known models:

| Model | Weights | `file` | Endpoints | Providers |
| --- | :-: | :-: | --: | --: |
| Claude Opus 5.5 | closed | yes | 6 | 5 |
| GPT-6.2 Astra | closed | yes | 6 | 4 |
| Gemini 4 Carbon | closed | yes | 5 | 2 |
| Qwen4-35B-A3B | open | no | 11 | 9 |
| DeepSeek V4.1 Flash | open | no | 33 | 23 |
| Kimi K3.1 Pro | open | no | 34 | 25 |
| GLM 5.4 | open | no | 9 | 9 |

Weights count as open when the catalog links the model to a Hugging Face repository. Across the whole catalog, all 34 of Anthropic's models list `file`, as do 87 of OpenAI's 99 and 28 of Google's 47. None of the 89 models from Qwen, DeepSeek, Moonshot and Z.ai do. The open-weight models have the most providers, up to 25 in this table, and the flag can't tell them apart, because it describes the model. I only sent PDFs to Qwen4's providers, so for the other open-weight models the table says what the catalog says, not what their providers do.

So I asked each provider directly. I pinned it, set `engine: native`, turned off fallbacks, and sent the résumé:

| Provider | Raw PDF | What came back |
| --- | :-: | --- |
| Venice | yes | 1,998 tokens, all four fields right |
| Alibaba | yes | 11,191 tokens, all four fields right |
| PrimeIntellect | no | `400 Invalid request.` |
| Chutes | no | `400 File content not currently supported` |
| Io Net | no | `400 Invalid request. Please check your input and try again.` |
| Makora | no | `400 Unsupported chat content part type: 'file'` |
| AkashML | no | the same message as Makora |
| Featherless | no | `400 The request was rejected as invalid.` |
| Morph | down | a 400 about the request body |

Three of the six refusals name the file part: Chutes, Makora and AkashML. The other three, PrimeIntellect, Io Net and Featherless, only say the request was invalid, but each of them answered when I pinned it and sent the scan as an image instead, so the file part is the likely cause.

Morph was listed with 0% uptime for the previous day, and it still was when I checked again later that day, so I can't tell whether its 400 had anything to do with the PDF. It's the only provider I couldn't test any further, so from here on, "every provider" means the other eight. The other two of the eleven endpoints belong to PrimeIntellect, which runs three at different prices: `fast`, `flex` and a standard fp8 one. Pinning `primeintellect` by name reached the standard one, here and everywhere else in this post. I never got a PDF through to `fast` or `flex`: my one try at each was stopped by a workspace setting I describe further down, before it reached PrimeIntellect. Both accepted an image.

So two of the nine providers take a PDF, six refuse it, and one was down. The catalog doesn't say which two. Their own docs do: Venice takes files for any model, and Alibaba lists the models it reads PDFs for, Qwen4-35B-A3B included. But nothing on the model page sends you there, and "no file input" gives you no reason to go looking. The two that do accept a PDF also read it in very different ways, which I'll come back to.

<div data-fig="pdf-endpoints"></div>

When a provider refuses, the SDK raises an exception, and its body holds the provider's answer in two places: `message` has the provider's top-level message, and `metadata.raw` has its whole response, as a string.

```python
import openai

try:
    resp = client.responses.create(...)
except openai.BadRequestError as e:
    meta = e.body.get("metadata") or {}
    print(meta.get("provider_name"), e.body["message"])
    print(meta.get("raw"))
```

Read both. Chutes's message, "File content not currently supported", says it all. When I sent Venice 13 page images, its message was "Invalid request parameters", and only `raw` said why: "At most 10 image(s) may be provided in one request."

Since the figure shows quantization: Featherless was the only bf16 endpoint, Chutes and Makora serve fp4, and Alibaba doesn't say. The router doesn't prefer higher precision by itself. If it matters to you, filter for it with `"provider": {"quantizations": ["bf16"]}`.

## What happens when you don't name an engine

Send the 13-page contract without a `plugins` field and OpenRouter bills $0.0264. Name the free parser and the same request bills $0.00045. Here are both on one provider, Io Net, using the first request of each so neither got a cache discount:

| Request | What ran | Pages reported | Cost |
| --- | --- | :-: | --: |
| no `plugins` | mistral-ocr | 10 ✗ | $0.0264 |
| `"engine": "cloudflare-ai"` | cloudflare-ai | 13 | $0.00045 |

Leaving out one field cost 59 times as much, and the model reported 10 pages instead of 13. Here is where each engine sends the file, with what each path cost on the contract:

<div data-fig="pdf-engine"></div>

The docs describe the three engines roughly like this:[^docs]

- `native` hands the file to the provider. The docs say it's only for models that take files natively, and it's charged as input tokens, however many the provider decides the file is worth.
- `cloudflare-ai` converts the PDF to markdown with Cloudflare Workers AI, for free. It extracts the text layer and doesn't do OCR, so a scan comes back empty.
- `mistral-ocr` runs OCR, at $2 per 1,000 pages. It also passes the model up to 8 images extracted from the file, and drops any beyond that.

[^docs]: OpenRouter, [PDF Inputs](https://openrouter.ai/docs/guides/overview/multimodal/pdfs). The older engine name `pdf-text` now maps to `cloudflare-ai`.

If you don't name one, the docs say OpenRouter uses native when the model supports files and `mistral-ocr` otherwise. The word that matters there is "model". Qwen4's catalog entry doesn't list files, so the first request above went through Mistral OCR.

That's where the bill comes from. OCR costs $0.002 a page whatever the model, and most providers charge $0.06 per million input tokens for Qwen4, so on a model this cheap the OCR fee is nearly the whole bill: $0.026 of the $0.0264. The free parser's text came to about 480 tokens a page, under $0.00003 a page at that price, so the ratio grows with the document, toward about 70 times on long ones. On a cheaper provider the gap is wider: the free parser cost $0.0003 for the contract on Venice and on Chutes, and the OCR fee doesn't change.

Pinning a provider doesn't change the rule, even a provider that reads PDFs itself. Here is the résumé pinned to Alibaba, with no engine named:

```python
extra_body = {"provider": {"only": ["alibaba"], "allow_fallbacks": False}}
# no "plugins" entry, so OpenRouter picks the engine
```

And here is the metadata that came back, trimmed to the useful parts:

```json
{
  "summary": "available=1, selected=Alibaba",
  "pipeline": [{
    "name": "file-parser",
    "summary": "Parsed 4 pages via mistral-ocr",
    "data": {"engine": "mistral-ocr", "page_count": 4}
  }]
}
```

Alibaba served the request, as pinned, but what it got was Mistral's text, not the PDF. Here is that request beside the same résumé sent with `native`, on both providers that read PDFs, and with the free parser on Alibaba. Each row is one pinned request:

| Pinned to | Request | `pipeline` | Tokens | Cost |
| --- | --- | --- | --: | --: |
| Venice | no `plugins` | Parsed 4 pages via mistral-ocr | 1,984 | $0.0081 |
| Venice | `"engine": "native"` | nothing | 1,998 | $0.0001 |
| Alibaba | no `plugins` | Parsed 4 pages via mistral-ocr | 1,984 | $0.0080 |
| Alibaba | `"engine": "native"` | nothing | 11,191 | $0.0007 |
| Alibaba | `"engine": "cloudflare-ai"` | nothing | 2,419 | $0.0002 |

On Venice, leaving out the engine cost 81 times what Venice charged to read the file itself. On Alibaba it cost about 12 times as much, as OpenRouter billed it, and that ratio could turn around. Alibaba's docs list a parsing fee of $0.003 a page, which OpenRouter didn't bill in any of my runs. With it, the native request would cost $0.0127, and the OCR default would be the cheaper of the two. One more detail: Alibaba charged less than its list price for the tokens in the no-`plugins` row, most likely a cache discount, since the same OCR text had reached it six minutes earlier through a request that named `mistral-ocr`. That one cost $0.0081.

The docs and my results disagree on one point. By the docs, `native` is only for models that take files natively, and Qwen4's entry says it doesn't. When I named it in the request, it went through anyway, and Venice and Alibaba both answered. So OpenRouter applies the model's flag when it picks the default, and not when you name the engine yourself. The one place I saw it enforce the rule was a workspace setting I describe further down.

It also means the default can change under you. If Qwen4's entry ever lists `file`, the same rule makes `native` the default. Unpinned, all five of my native requests ended up on Venice, so on that day an unpinned scan with no engine named would likely come back empty instead of read. Naming the engine protects you from that too.

The page counts went wrong as well. With OCR the model reported 1 page for the 4-page résumé and 10 for the 13-page contract, while the metadata says Mistral parsed 4 and 13. With `cloudflare-ai` it reported 4 and 13. So every page was parsed and billed, and the count went wrong after that, I don't know where. It isn't only OCR, either: Venice's native path also called the résumé one page.

## Same document, different bills

The same file can come back right or empty, with the right page count or the wrong one, and the 13-page contract cost anywhere from $0.0003 to $0.0264 depending on the path. What decides it is what the model is shown. Venice's native path and `cloudflare-ai` give the model the text layer, `mistral-ocr` gives it OCR text plus any images it extracts, and Alibaba's native path and page images let it look at the pages. The scan's table, near the top, lists them in that order, and so do the two below.

In each table, "Fields" is how many of the requested fields the model got right, checked by a script against the document. "Pages" is the page count the model reported, with ✗ where it was wrong. "Cost" is what OpenRouter billed for one request, with no cache discount. How each row was run is under the tables.

**The résumé** (4 pages, text layer). Every path found the four fields, but Venice and OCR both reported one page.

| Path | Fields | Pages | Tokens | Cost |
| --- | :-: | :-: | --: | --: |
| native, Venice | 4/4 | 1 ✗ | 1,998 | $0.0001 |
| `cloudflare-ai` | 4/4 | 4 | 2,419 | $0.0002 |
| `mistral-ocr` | 4/4 | 1 ✗ | 1,984 | $0.0081 |
| native, Alibaba | 4/4 | 4 | 11,191 | $0.0007 |
| page images | 4/4 | 4 | 3,744 | $0.0002 |

**The contract** (13 pages, text layer, signature page). Every path found all seven fields, so the difference is the bill. OCR cost 59 times as much as the free parser and reported 10 pages, and Alibaba's native path, as OpenRouter billed it, cost almost three times as much as the page images.

| Path | Fields | Pages | Tokens | Cost |
| --- | :-: | :-: | --: | --: |
| native, Venice | 7/7 | 13 | 6,064 | $0.0003 |
| `cloudflare-ai` | 7/7 | 13 | 6,356 | $0.00045 |
| `mistral-ocr` | 7/7 | 10 ✗ | 6,137 | $0.0264 |
| native, Alibaba | 7/7 | 13 | 35,507 | $0.0022 |
| page images | 7/7 | 13 | 12,071 | $0.0008 |

Three more things are worth a closer look.

**Venice and Alibaba both accept PDFs, but they do different things with them.** Venice extracts the text layer itself, at about 470 tokens a page, so it's cheap and fast on born-digital files and blind on scans. Alibaba looks at the pages, at about 2,750 tokens per Letter page, which is three times what the same page costs as a 100 dpi image. The contract's last page shows the difference. Venice described "a digital seal reading 'FIRMA ELECTRÓNICA AVANZADA · VERIFIED · SIGNED 28·10·2026'", which is text it found in the file. Alibaba described "a circular 'FIRMA ELECTRÓNICA AVANZADA' stamp". The stamp is round, and nothing in the text layer says so.

**The free parser fails quietly on scans.** `cloudflare-ai` found no text in the poster, and the whole prompt came to 137 tokens. The model was honest about it: it returned empty fields and said the document "appears to be essentially empty". The response itself was an ordinary 200, and the metadata didn't mention the parser, so check for empty parses yourself.

**Prompt caching moves the meter too.** On providers that cache, an identical second request costs less. Sending the 13 contract pages to Makora cost $0.00078 the first time and $0.00013 the second. If you compare costs across runs, compare first runs, as the tables above do.

How the rows were run, all on December 7:

- **Native rows** were pinned to the provider named, one request each, so they're at that provider's price: $0.04 per million input tokens on Venice and $0.06 on Alibaba. Alibaba's docs also list a parsing fee of $0.003 a page ($0.0033 in Singapore), which would add $0.039 or more to the contract's cost. None of the Alibaba costs here includes it: they're tokens alone. The same docs require a `filename` with base64 input, and I sent none, so either OpenRouter changed the file part on the way or Alibaba let it through without one. Nothing in the response says which, so I can't tell you exactly what Alibaba received.
- **Parser rows** weren't pinned. The router sent most of them to Io Net, after Venice answered with a 429 or a 400, and every cost in those rows is Io Net's, at $0.06. The parse happens before routing, so each parse came to the same token count on every provider that served it.
- **Leaving out the engine** ran `mistral-ocr` every time, pinned or not. The metadata said so on each of those requests, and the fields, pages and tokens matched the `mistral-ocr` rows, so it has no row of its own here. The pinned ones are in the table under "What happens when you don't name an engine".
- **Page images** were 100 dpi renders. I pinned the scan and the contract to each of the eight providers, and every provider that answered got the same fields and tokens: seven on the scan and five on the contract, while the rest refused or timed out, as described further down. Their cost is at $0.06 per million, what most providers charge. The résumé went once, unpinned, and Io Net answered after Venice refused its four images.
- **Tokens** are `usage.input_tokens`, the input as billed, including 64 to 111 tokens for the instruction.
- **Cost** includes the answer, 41 to 232 tokens depending on the document and the path, at the provider's output price of $0.29 to $0.36 per million. On each of the 247 requests where I logged the provider's own price, from `usage.cost_details`, OpenRouter billed 99% of it, plus $0.002 a page when OCR ran.
- **Prompts** asked for JSON and nothing else. The contract's is below. The résumé's asked for the name, headline, city, current employer and page count, and the scan's for the title, who proclaimed it, the number of articles, the first sentence of Article 1 and the page count. A field counted as right when it held the expected value, such as Santiago for the city.

```python
PROMPT = ('Read the attached contract and reply with JSON only, no prose: '
          '{"parties": [string], "effective_date": string, "initial_term_months": integer, '
          '"monthly_fee_usd": number, "governing_law": string, '
          '"termination_for_convenience_notice_days": integer, "signatories": [string], '
          '"page_count": integer, "signature_page": "one sentence describing what the last page looks like"}')
```

## Pinning a provider and naming a parser

Parsing happens before routing, so you can pin a provider and still name a parser. Every combination I tried worked: `cloudflare-ai` pinned to Alibaba or to AkashML, and `mistral-ocr` pinned to Alibaba.

```python
extra_body = {
    "plugins": [{"id": "file-parser", "pdf": {"engine": "cloudflare-ai"}}],
    "provider": {"only": ["alibaba"], "allow_fallbacks": False},
}
# 200 and 2,419 input tokens: Alibaba got the parsed text, not the file
```

With `mistral-ocr` the metadata showed the parse. With `cloudflare-ai` it showed nothing, in this run or any other, as the pinned table further up shows, but here the token count gives it away: 2,419 input tokens, the same as the free parser's output on any provider, against 11,191 when Alibaba reads the file itself. Against the other text paths the count is a weaker tell. On the same résumé, OCR came to 1,984 tokens and Venice's own extraction to 1,998, so a count near 2,000 doesn't say which of the three ran. What the free parser should cost is about 480 tokens a page of born-digital text: the contract's 13 pages came to 6,356 with the instruction. So when it matters, check the `pipeline` field, and check the token count against what the path you asked for should cost. It's also worth knowing what naming a parser means for a confidential document: the bytes go to Cloudflare or Mistral before any provider sees them. With `native` pinned to one provider, they reach only that provider.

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

content = [{"type": "input_text", "text": PROMPT}]
for page in sorted(tmp.glob("p-*.png")):
    b64 = base64.b64encode(page.read_bytes()).decode()
    content.append({"type": "input_image", "detail": "auto",
                    "image_url": f"data:image/png;base64,{b64}"})

resp = client.responses.create(
    model="qwen/qwen4-35b-a3b",
    input=[{"type": "message", "role": "user", "content": content}],
)
```

In the request, the only change from the opening example is the part type: one `input_image` per page where there was one `input_file`. What changes is who converts the PDF. A file part leaves that to someone else, and the engine setting and the provider decide who. Image parts arrive already converted: no parser runs, the engine setting doesn't apply, and the provider gives the pixels to the model's vision encoder like any other image.

| | A file part | Image parts |
| --- | --- | --- |
| You send | the PDF, in one part | one part per page, rendered by you |
| Converted by | OpenRouter's parser, or the provider with `native` | you, before sending |
| Taken as sent by | 2 of 9 providers, Venice and Alibaba | all eight that were up |
| The model reads | text, OCR text, or text with images, depending on the path | the pixels you sent |
| Tokens set by | whoever converted it | your resolution: 920 a Letter page at 100 dpi |
| Extra fees | $2 per 1,000 pages with `mistral-ocr`; Alibaba lists $3 per 1,000, not billed in my runs | none |
| Limits | 5 MiB and 25 files on `cloudflare-ai`, 5 files natively on Venice | 3 images on Venice, 8 on Io Net, 250 on Alibaba |

Because you render the pages, you choose the resolution, so you can price a request before you send it (the next section shows how), and you know what the model was given, because you made it. The resolution is the only dial: on Makora, one 100 dpi page billed the same 1,031 input tokens, page and instruction, with `"detail": "auto"`, with `"low"` and with no `detail` at all. What you give up is the text layer: the model reads every character off the pixels, so a page is only as legible as your render. At 100 dpi, every field in these three documents was.

Images and Alibaba's native path were the only two that got every field right on all three documents and the page count right on the résumé and the contract, and images cost less than Alibaba on both of those. On the contract's signature page they also picked up the QR code, which the text-only paths never mentioned. The 13-page contract cost $0.0008 as images, less than twice what the free parser cost on Io Net, while the OCR default cost 34 times as much.

Providers still differ here. Pinned, two of the eight refused the 13-page contract, and a third was unreliable:

- Venice accepts at most 3 images per request. Send more than 10 and its gateway says the limit is 10; send 4 to 10 and the server behind it says "At most 3 image(s) may be provided in one prompt."
- Io Net accepts at most 8 ("supports at most 8 multimodal inputs per request").
- Chutes took every synthetic image in the billing check further down, but real page renders were another matter. Three pinned requests with real pages and a real question ended after about three minutes with "The operation was aborted". The error code inside was 504 and the HTTP status was 200, so check the body and not only the status. About 50 minutes later the same pinned contract went through in 139 seconds with every field right, while three unpinned requests around the same time got a 504 from Chutes before the router moved on. The other providers answered in 3 to 11 seconds. The next day Chutes went through again, in 60 seconds, while the others took 4 to 21. I don't know what made the difference. The billing check that Chutes passed sent synthetic images with a two-character prompt, and the failures sent real pages with a real question, so either change could matter, and I never sent real pages with the short prompt to tell them apart. Both successes sent the same contract pages and question as one of the failures.

Unpinned, you mostly don't see this, because the router tries the next provider. For the contract, the metadata showed Venice 400, then Io Net 400, then Makora 200, and the answer came back in 7 seconds. When Chutes was tried first and returned its 504, the same request took 35 seconds. Either way the request succeeds, until you pin a provider for some unrelated reason and your 13-page document stops going through.

<div data-fig="pdf-router"></div>

## How a page becomes tokens

Images are the path I'd pick, so it helps to be able to price them before sending anything. The rules are in the model's `preprocessor_config.json` on Hugging Face:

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

Above 423 dpi a Letter page is over the budget and gets shrunk back, so you upload more pixels and pay for the same tokens. For A4 the ceiling is 415 dpi. The last column is only the model's limit. With small test images, the router refused more than 681 per request on providers with a 1M-token context, so the first row may really stop at 681 (more on that below).

For body text, 100 dpi is plenty. At that resolution a page costs about twice its extracted text, 920 tokens against roughly 500, which on this model is a fraction of a cent for a whole contract.

## Checking the bill

A formula is only useful if the providers bill by it. The check is a subtraction: pin a provider, send a two-character prompt with and without an image, and take the difference in `usage.input_tokens`.

```python
def input_tokens(slug: str, content: list) -> int:
    resp = client.responses.create(
        model="qwen/qwen4-35b-a3b",
        input=[{"type": "message", "role": "user", "content": content}],
        extra_body={"provider": {"only": [slug], "allow_fallbacks": False}},
    )
    return resp.usage.input_tokens

def billed_image_tokens(slug: str, png_b64: str) -> int:
    ok = {"type": "input_text", "text": "ok"}
    img = {"type": "input_image", "detail": "auto",
           "image_url": f"data:image/png;base64,{png_b64}"}
    return input_tokens(slug, [ok, img]) - input_tokens(slug, [ok])
```

I ran it on all eight providers with synthetic PNGs at seven sizes, from 425×550 up to 5100×6600, one of them the size of the scan's 100 dpi render. Every provider billed exactly the prediction plus two, at every size. Quantization made no difference either: the bf16 provider billed the same as the fp4 and fp8 ones, because the resizing happens before the weights are involved. The figure shows five of the seven sizes. Real pages bill the same way: the contract's 13 pages came to 12,071 input tokens on every provider that took them, which is 13 × 920 plus the 111-token instruction.

<div data-fig="pdf-bill-audit"></div>

## Size and count limits

OpenRouter's docs don't list any of these. Its [errors page](https://openrouter.ai/docs/api_reference/errors-and-debugging) says a request body over the maximum allowed size gets a 413, without saying what the maximum is.[^files] So I made the payloads bigger until something broke.

[^files]: OpenRouter also has a separate Files API with a 100 MB cap. Everything here uses the inline `file_data` path.

**File size.** These were valid one-page PDFs, padded with random bytes to exact sizes.

| Path | Result |
| --- | --- |
| `cloudflare-ai` | 5 MiB: 5,240,002 bytes worked, and 5,245,002 failed with "The file exceeds the maximum size supported by the file parser." |
| `mistral-ocr` | 32, 40, 50, 64 and 75 MB all worked. 75 MB took 57 seconds. |
| native, Venice | 32 MB failed with `413 Request Entity Too Large`. Venice's docs give 25 MB per file. |
| native, Alibaba | 32 MB failed with "A Timeout Occurred" after 135 seconds, although Alibaba's docs allow 150 MB. |
| page images | 49.6 MB in one request worked. 59.6 MB failed with "Downloaded image content cannot exceed 30MB". |

The OCR path took the biggest file, a 75 MB PDF, which is 100 MB once base64-encoded. Page images stopped between 49.6 and 59.6 MB in one request, although the error says the limit is 30MB. Neither Venice nor Alibaba read a 32 MB PDF natively.

**Attachment count.** These were tiny one-page PDFs, each with a different secret word, and a question asking for all of the words.

| Path | Result |
| --- | --- |
| `cloudflare-ai` | 25 files. With 26, 30 or 40, the model found only the words from the last 25 files, so with 30 it saw files 6 to 30. The token count stayed flat, and the response was an ordinary 200. |
| `mistral-ocr` | 40 of 40, for $0.08 |
| no engine | 30 of 30, for $0.06, since that is Mistral OCR |
| native, Venice | 5. The sixth file gets "At most, 5 file(s)". |
| native, Alibaba | 20 of 20. I didn't try more. |

The `cloudflare-ai` row is the one to remember. Every file before the last 25 disappears, and nothing in the response says so.

**Image count.** These were 64×64 test images, searching for the largest count each provider accepted in one request.

| Provider | Most images | What stopped it |
| --- | --: | --- |
| PrimeIntellect | 681 | the router's estimate, explained below |
| Makora | 681 | the same |
| AkashML | 681 | the same |
| Chutes | 480 | 496 and 512 timed out, so this looks like a time limit, not a count |
| Alibaba | 250 | "Exceeded limit on max number of data-uri items : 250" |
| Featherless | 143 | from 144 up it answered "produced no output" |
| Io Net | 8 | "supports at most 8 multimodal inputs per request" |
| Venice | 3 | "At most 3 image(s) may be provided in one prompt" |

The 681 comes from the router, not from the providers. The refusals at 682 came back with no provider attached, and unpinned requests stopped at the same number. Before sending a request, OpenRouter estimates its size, and it counted 1,536 tokens for each of these images, which really cost 66 each. At 682 images that came to 1,047,552 tokens of images, plus 1,535 it counted as text, though the prompt was "ok", and 4 for the output. The total, 1,049,091, is just over the 1,048,576-token context, so the request was refused, although at 66 tokens an image it would have billed 45,036. I only tried this with tiny images, so I don't know whether a full page also counts as 1,536. If it does, a document of more than 681 pages at 100 dpi would be refused, even though at 920 tokens a page it would fit.

## The contract, five ways

Here is the contract as a race. Each lane moves at its measured latency, and when a lane finishes, a bar shows what it cost, scaled to the most expensive lane.

<div data-fig="pdf-cost-race"></div>

| Path | Latency | Cost | Pages |
| --- | --: | --: | :-: |
| native, Venice | 3.2 s | $0.0003 | 13 |
| native, Alibaba | 16.1 s | $0.0022 | 13 |
| page images | 3.1 to 10.7 s | $0.0008 | 13 |
| `cloudflare-ai` | 2.3 to 3.0 s | $0.00045 | 13 |
| `mistral-ocr` | 5.5 to 6.1 s | $0.0264 | 10 |

Latency leaves out cached repeats, which also come back faster, and requests that reached Chutes, whose delays are covered earlier. Costs are the same as in the contract table. All five paths got the seven fields right, so the differences are at the edges. OCR miscounted the pages and cost 59 times as much as the free parser. On the signature page, the two paths that read only text, Venice and the free parser, never mentioned the QR code, while OCR, images and Alibaba all did. Only Alibaba described the stamp as round.

### Asking a follow-up

The Responses API keeps nothing between requests, so a second question about a document sends the document again, and a parser parses it again. I asked the scan a second question through `mistral-ocr`:

```python
OCR = {"plugins": [{"id": "file-parser", "pdf": {"engine": "mistral-ocr"}}]}
user_turn = {"type": "message", "role": "user", "content": [
    {"type": "input_text", "text": PROMPT},
    {"type": "input_file", "file_data": pdf},
]}
question = "Quote article 2's first sentence."

first = client.responses.create(
    model="qwen/qwen4-35b-a3b", input=[user_turn], extra_body=OCR)

followup = client.responses.create(
    model="qwen/qwen4-35b-a3b", extra_body=OCR,
    input=[
        user_turn,  # the same text and file, sent again
        {"type": "message", "role": "assistant",
         "content": [{"type": "output_text", "text": first.output_text}]},
        {"type": "message", "role": "user",
         "content": [{"type": "input_text", "text": question}]},
    ])
```

The metadata said "Parsed 1 page via mistral-ocr" both times, and both requests cost $0.0021, almost all of it the OCR fee. At $0.002 a page, every question about the contract would pay another $0.026. OpenRouter's PDF docs describe a way around this, sending the parse back from the first response's `annotations`, but it doesn't work here: the annotations came back empty, and the docs say the ones this API does return can't be sent back.

The other paths have no fee to repeat. `cloudflare-ai` parses again for free, and page images have nothing to parse: each turn sends them again as input, and on providers that cache, the repeat costs less.

## Try it yourself

<div data-fig="pdf-model-lab"></div>

The lab puts the measurements together. Pick a route, an engine and a kind of document, and it resolves the request pinned to each of the eight providers. It doesn't send anything: each bill is scaled from the requests above, the contract's for born-digital files and the scan's for scans, at 99% of the provider's price with the answer included, and the readout shows the arithmetic. Where I didn't test something, it says so instead of guessing. The opening view sends the 13-page contract as images: Venice and Io Net refuse it, and Chutes shows the 504 it returned on six of my eight requests with real pages. Switch to the 3-page preset and only Chutes is left. Send a scan natively and Venice and Alibaba split. Drop the engine and every provider lands on the OCR bill, Venice and Alibaba included.

## What I'd do

1. **Always name the engine.** Use `cloudflare-ai` for born-digital PDFs, keeping each file under 5 MiB and each request to 25 files or fewer. Leaving the engine out runs OCR on every page, at $0.002 a page, even on a provider you pinned because it reads PDFs. For scans, `mistral-ocr` works on any provider, but on my scan it was the most expensive of the three paths that read it: $0.0022, against $0.0006 as a page image and $0.0004 natively on Alibaba. I'd use it only when I have to send the file and can't pin Alibaba.
2. **For anything that matters, send page images at 100 dpi.** They read the scan and the signature page, and the 13-page contract cost $0.0008. That's on three documents with ordinary body text. I didn't try small print, dense tables, handwriting or other scripts, where 100 dpi may not be enough, and only Alibaba's native path saw that the stamp was round. Every provider takes images, but each has its own limit, so if you pin one, check it first (Venice 3, Io Net 8, Alibaba 250). Don't pin Chutes for real pages: it failed six of my eight requests with them. Unpinned, the router finds a provider that takes them, though the retries can add half a minute.
3. **If you want native PDF input, pin the provider, and choose it for how it reads.** Venice reads only the text layer. It got the born-digital contract right for $0.0003, as little as the free parser cost on the cheapest providers, but it returns a scan empty and it called the four-page résumé one page. Alibaba reads the pages, at about three times the tokens of 100 dpi images on a Letter page. Its docs also list a parsing fee of $0.003 a page that OpenRouter didn't bill me, and if that fee ever shows up, Alibaba's native path costs more than the OCR default. Unpinned, all five of my native requests were refused by Chutes and then answered by Venice, so the scan came back empty, and that only holds while Venice answers: it returned 429s the same day. If you want Alibaba's reading, pin it with `"only": ["alibaba"]`.
4. **Send the metadata header, and check the answer against what you sent.** `attempts` shows which providers refused you, and `pipeline` shows whether OCR ran and how many pages it charged for. The free parser never showed up there in my runs, so check the token count too, in `usage.input_tokens`: about 480 tokens a page of born-digital text through the free parser, 920 a page as 100 dpi images, and next to nothing for a scan that came back empty. The count can't tell OCR from Venice's own extraction, and it stays flat when the free parser drops the files past the 25th, so ask for the page count as well. It came back wrong on OCR and on Venice even when every field was right. And read the body, not only the status: Chutes put a 504 inside a 200.
5. **Expect every follow-up to pay for the parse again.** On the Responses API, each question sends the file again and OpenRouter parses it again, so through `mistral-ocr`, each question about the contract costs another $0.026. The free parser parses again for nothing, and with page images, as in 2, there's no parse at all: every turn sends the pages again, and caching is what makes the repeat cheaper.

**The second pass.** After writing these, I re-ran the first four: 36 requests over about two and a half minutes, for under two cents. They covered the free parser on the contract and at its 5 MiB and 25-file edges, OCR on the scan, no engine on the résumé, the contract as images pinned to each of the eight providers and twice unpinned, the image caps on Venice, Io Net and Alibaba, and native requests pinned and unpinned. Each instruction held. Three facts in them come from that pass: Chutes's first success with real pages, the 504s that unpinned image requests got from Chutes before the router moved on, and the five unpinned native requests that Venice answered. The fifth rests on the two-turn test under "Asking a follow-up".

**The third pass.** The first two passes ran on OpenRouter's Chat Completions API. The next day I re-ran the contract through the Responses API, which every example here uses: as page images pinned to each of the eight providers and once unpinned, natively on Venice and Alibaba, and through the free parser. The input tokens matched the first day's on every path, apart from Alibaba's native one, at 35,529 against 35,507. Every answer got the seven fields and the 13 pages right, Venice and Io Net refused the 13 images again, and Chutes had its second success. The `detail` test, the error bodies and the two-turn follow-up also come from this pass, which cost about a cent and a half in all.

What the model sees of a PDF depends on who converts it, OpenRouter or the provider, and the catalog describes only the model. If PDFs matter to your application, run your own documents through the providers you'll actually use before you trust anyone's numbers, mine included. You can rerun two of mine: the résumé and the contract are linked at the top, and the contract's prompt is under the bills tables. The scan isn't published.

_Measured on December 7, 2026, and re-checked on December 8, against `qwen/qwen4-35b-a3b` (deployment `qwen4-35b-a3b-20261203`), with the metadata header on, temperature 0, reasoning off, and no `filename` on any file part. Prices and provider lists change every week._
