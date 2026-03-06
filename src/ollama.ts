import ollama from "ollama";

export async function embed(input: string) {
  const response = await ollama.embed({
    model: "qwen3-embedding:0.6b",
    input,
  });
  return response.embeddings[0];
}
