import { client } from "./opensearch.ts";
import { embed } from "./ollama.ts";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// const clientInfo = await client.info();
// console.log(clientInfo.body);

// eslint-disable-next-line @typescript-eslint/no-explicit-any

const indexName = "test_index";
// await deleteIndex(indexName);

// const createdIndex = await createIndex(indexName, properties);
// console.log(createdIndex.body);

// eslint-disable-next-line @typescript-eslint/no-explicit-any

// const articles = await readFile(
//   join(import.meta.dirname, "..", "data", "sports.txt"),
//   "utf-8",
// );
// const lines = articles.split("\n").filter((line) => line.length > 0);
// const documents = await Promise.all(
//   lines.map(async (line) => ({
//     title: line,
//     year: 2026,
//     vector: await embed(line),
//   })),
// );

// eslint-disable-next-line @typescript-eslint/no-unsafe-argument
// await Promise.all(documents.map((doc) => addDocument(indexName, doc)));

// console.log(
//   (await vectorSearch("a game they like to play in new zealand")).hits.hits,
// );
