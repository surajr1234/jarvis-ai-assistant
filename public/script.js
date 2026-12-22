
const messages = document.getElementById("messages");
const chatForm = document.getElementById("chatForm");
const messageInput = document.getElementById("messageInput");
const sendButton = document.getElementById("sendButton");
const micButton = document.getElementById("micButton");
const clearButton = document.getElementById("clearButton");

const reactor = document.getElementById("reactor");
const assistantState = document.getElementById("assistantState");
const assistantSubtitle = document.getElementById("assistantSubtitle");
const micHint = document.getElementById("micHint");
const statusText = document.getElementById("statusText");

let history = [];
let busy = false;
let recognition = null;

function setState(state, subtitle) {
    assistantState.textContent = state;
    assistantSubtitle.textContent = subtitle;

    reactor.classList.remove("listening", "speaking");

    if (state === "LISTENING") reactor.classList.add("listening");
    if (state === "SPEAKING") reactor.classList.add("speaking");
}

function addMessage(role, content) {
    const item = document.createElement("div");
    item.className = `message ${role}-message`;

    const label = document.createElement("span");
    label.className = "message-label";
    label.textContent = role === "user" ? "YOU" : "JARVIS";

    const text = document.createElement("div");
    text.textContent = content;

    item.append(label, text);
    messages.appendChild(item);
    messages.scrollTop = messages.scrollHeight;
}

async function speak(text) {
    setState("SPEAKING", "JARVIS is responding...");

    try {
        const response = await fetch("/api/voice", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text })
        });

        if (!response.ok) throw new Error("Voice service unavailable");

        const audioBlob = await response.blob();
        const audioUrl = URL.createObjectURL(audioBlob);
        const audio = new Audio(audioUrl);

        await new Promise((resolve) => {
            audio.onended = resolve;
            audio.onerror = resolve;
            audio.play().catch(resolve);
        });

        URL.revokeObjectURL(audioUrl);
    } catch (error) {
        console.error("Voice error:", error);
    } finally {
        setState("AT YOUR SERVICE", "Good day, sir. How may I assist you?");
    }
}

async function askJarvis(text) {
    if (!text.trim() || busy) return;

    busy = true;
    sendButton.disabled = true;
    micButton.disabled = true;

    addMessage("user", text);
    history.push({ role: "user", content: text });

    setState("THINKING", "Processing your request...");

    try {
        const response = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages: history })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Unable to contact JARVIS.");
        }

        history.push({ role: "assistant", content: data.answer });
        addMessage("assistant", data.answer);

        await speak(data.answer);

    } catch (error) {
        addMessage("assistant", `I'm sorry, sir. ${error.message}`);
        setState("SYSTEM ALERT", "Please check the connection.");
    } finally {
        busy = false;
        sendButton.disabled = false;
        micButton.disabled = false;
        messageInput.focus();
    }
}

chatForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const text = messageInput.value.trim();
    if (!text) return;

    messageInput.value = "";
    await askJarvis(text);
});

clearButton.addEventListener("click", () => {
    history = [];
    messages.replaceChildren();
    addMessage("assistant", "Communication channel cleared, sir.");
    setState("AT YOUR SERVICE", "Ready for your next instruction.");
});

if ("webkitSpeechRecognition" in window || "SpeechRecognition" in window) {
    const SpeechRecognition =
        window.SpeechRecognition || window.webkitSpeechRecognition;

    recognition = new SpeechRecognition();
    recognition.lang = "en-GB";
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => {
        setState("LISTENING", "I'm listening, sir...");
        micHint.textContent = "LISTENING...";
    };

    recognition.onresult = async (event) => {
        const text = event.results[0][0].transcript;
        messageInput.value = "";
        await askJarvis(text);
    };

    recognition.onerror = (event) => {
        console.error("Microphone error:", event.error);
        setState("AT YOUR SERVICE", "Microphone error. Please try typing.");
    };

    recognition.onend = () => {
        micHint.textContent = "CLICK TO SPEAK";
        if (!busy) {
            setState("AT YOUR SERVICE", "Good day, sir. How may I assist you?");
        }
    };

    micButton.addEventListener("click", () => {
        if (!busy) recognition.start();
    });
} else {
    micButton.disabled = true;
    micHint.textContent = "VOICE INPUT NOT SUPPORTED IN THIS BROWSER";
}

async function checkServer() {
    try {
        const response = await fetch("/api/health");
        if (!response.ok) throw new Error("Offline");
        statusText.textContent = "SYSTEM ONLINE";
    } catch {
        statusText.textContent = "SYSTEM OFFLINE";
    }
}

checkServer();
