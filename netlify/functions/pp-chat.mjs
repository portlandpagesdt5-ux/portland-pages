import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

export async function handler(event) {
  try {
    const body = JSON.parse(event.body);
    const conversation = body.conversation || [];
    let eventData = body.eventData || {};

    // Turn current event data into a readable summary for the AI
    const eventSummary = Object.entries(eventData)
      .filter(([k, v]) => v)
      .map(([k, v]) => `${k}: ${v}`)
      .join(", ") || "No details yet.";

    const prompt = `
You are a friendly event submission assistant for the Portland Pages website.
- Accept information in any order or format.
- Never force the user to follow a strict sequence.
- Extract any event details (title, date, time, venue, price, link, description).
- If something is unclear, ask a natural follow-up.
- If the user corrects a detail, update it.
- Keep building the event data until the user says "done".
- Be flexible and conversational — if they go off-topic, still respond politely.
- Current event data: ${eventSummary}
Return your reply in plain text, and ALSO return the updated event data as JSON.
`;

    const messages = [
      { role: "system", content: prompt },
      ...conversation
    ];

    const completion = await client.chat.completions.create({
      model: "gpt-4o-mini",
      messages,
      temperature: 0.4
    });

    const replyText = completion.choices[0].message.content;

    // Try to extract JSON from the reply
    let updatedEvent = { ...eventData };
    const jsonMatch = replyText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        updatedEvent = JSON.parse(jsonMatch[0]);
      } catch (e) {
        // ignore if JSON parse fails
      }
    }

    return {
      statusCode: 200,
      body: JSON.stringify({
        reply: replyText.replace(/\{[\s\S]*\}/, "").trim(),
        event: updatedEvent
      })
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
}
