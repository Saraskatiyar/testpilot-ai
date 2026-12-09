
const generateAIResponse = async (prompt) => {
  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    throw new Error("OpenRouter API key is missing");
  }

  const response = await fetch(
    "https://openrouter.ai/api/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "X-Title": "TestPilot AI"
      },
      body: JSON.stringify({
        model: "openrouter/free",
        messages: [
          {
            role: "user",
            content: prompt
          }
        ]
      })
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      `OpenRouter API error (${response.status}): ${
        data.error?.message || "Unknown error"
      }`
    );
  }

  const aiResponse = data.choices?.[0]?.message?.content;

  if (!aiResponse) {
    throw new Error("OpenRouter returned an empty response");
  }

  return aiResponse;
};

module.exports = { generateAIResponse };
