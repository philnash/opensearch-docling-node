import { IndexSettings } from "@opensearch-project/opensearch/api/_types/indices._common.js";
import { vectorSearch } from "../opensearch.ts";
import { Property } from "@opensearch-project/opensearch/api/_types/_common.mapping.js";
import { Model } from "./model.ts";

interface ChunkDocument extends Record<string, unknown> {
  text: string;
  source: string;
  mimetype: string;
  file: string;
  page_numbers?: number[];
  vector: number[];
}

export class Chunk extends Model<ChunkDocument> {
  static indexName = "chunks";

  static properties: Record<string, Property> = {
    text: { type: "text" },
    source: { type: "keyword" },
    mimetype: { type: "keyword" },
    file: { type: "keyword" },
    page_numbers: { type: "integer" },
    vector: {
      type: "knn_vector",
      dimension: 1024,
      space_type: "cosinesimil",
    },
  };

  static indexSettings: IndexSettings = {
    number_of_shards: 1,
    number_of_replicas: 0,
    knn: true,
  };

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
