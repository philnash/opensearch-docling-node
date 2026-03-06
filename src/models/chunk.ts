import {
  createIndex,
  indexExists,
  addDocument,
  vectorSearch,
  updateDocument,
} from "../opensearch.ts";
import { Property } from "@opensearch-project/opensearch/api/_types/_common.mapping.js";

interface ChunkDocument {
  text: string;
  source: string;
  mimetype: string;
  vector: number[];
}

const properties: Record<string, Property> = {
  text: { type: "text" },
  source: { type: "keyword" },
  mimetype: { type: "keyword" },
  vector: {
    type: "knn_vector",
    dimension: 1024,
    space_type: "cosinesimil",
  },
};

export class Chunk {
  static indexName = "chunks";

  static async init() {
    if (!(await indexExists(this.indexName))) {
      await createIndex(this.indexName, properties);
    }
    return new this();
  }

  async add(document: ChunkDocument) {
    return await addDocument(Chunk.indexName, document);
  }

  async update(id: string, document: ChunkDocument) {
    return await updateDocument(Chunk.indexName, id, document);
  }

  async vectorSearch(
    query: string,
    options?: {
      size: number;
      k?: number;
      filter?: Record<string, string>;
    },
  ) {
    return await vectorSearch<ChunkDocument>(Chunk.indexName, query, options);
  }
}
