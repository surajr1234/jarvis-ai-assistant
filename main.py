
import os
from pathlib import Path
from typing import Literal

import edge_tts
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from openai import AsyncOpenAI
from pydantic import BaseModel, Field

load_dotenv()

app = FastAPI(title="JARVIS AI Assistant")

VOICE = "en-GB-RyanNeural"

ACCOUNT_ID = os.getenv("CLOUDFLARE_ACCOUNT_ID")
API_TOKEN = os.getenv("CLOUDFLARE_API_TOKEN")
MODEL = os.getenv(
    "CLOUDFLARE_MODEL",
    "@cf/zai-org/glm-4.7-flash"
)

SYSTEM_PROMPT = """
You are JARVIS, a sophisticated personal AI assistant.
Speak in refined, natural British English.
Be polite, intelligent, helpful and concise.
Address the user as sir occasionally, not in every sentence.
You are inspired by the JARVIS assistant from Iron Man.
Never claim to control a device or perform an action
unless that action was actually performed.
"""


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=20)


class VoiceRequest(BaseModel):
    text: str = Field(min_length=1, max_length=1500)


def get_ai_client():
    if not ACCOUNT_ID or not API_TOKEN:
        raise HTTPException(
            status_code=503,
            detail="Cloudflare credentials are not configured."
        )

    return AsyncOpenAI(
        api_key=API_TOKEN,
        base_url=(
            f"https://api.cloudflare.com/client/v4/"
            f"accounts/{ACCOUNT_ID}/ai/v1"
        )
    )


@app.get("/api/health")
async def health():
    return {
        "status": "online",
        "assistant": "JARVIS",
        "voice": VOICE,
        "ai_provider": "Cloudflare Workers AI"
    }


@app.post("/api/chat")
async def chat(request: ChatRequest):
    try:
        client = get_ai_client()

        messages = [
            {"role": "system", "content": SYSTEM_PROMPT}
        ]

        messages.extend([
            message.model_dump()
            for message in request.messages
        ])

        response = await client.chat.completions.create(
            model=MODEL,
            messages=messages,
            max_tokens=700
        )

       # print("CLOUDFLARE RESPONSE:", response.model_dump())

        answer = response.choices[0].message.content

        if not answer:
            raise HTTPException(
                status_code=502,
                detail="Cloudflare returned an empty answer."
    )

        return {"answer": answer.strip()}
    except HTTPException:
        raise
    except Exception as error:
        print("Cloudflare AI error:", repr(error))
        raise HTTPException(
            status_code=502,
            detail="JARVIS could not reach the AI service."
        )


@app.post("/api/voice")
async def voice(request: VoiceRequest):

    async def generate_audio():
        communicator = edge_tts.Communicate(
            request.text,
            VOICE
        )

        async for chunk in communicator.stream():
            if chunk["type"] == "audio":
                yield chunk["data"]

    return StreamingResponse(
        generate_audio(),
        media_type="audio/mpeg",
        headers={"Cache-Control": "no-store"}
    )


# Serve frontend locally.
# On Vercel, static files are served automatically from /public.
if not os.getenv("VERCEL"):
    BASE_DIR = Path(__file__).resolve().parent
    PUBLIC_DIR = BASE_DIR / "public"

    app.mount(
        "/",
        StaticFiles(directory=str(PUBLIC_DIR), html=True),
        name="public"
    )
