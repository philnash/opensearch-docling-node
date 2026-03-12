import { openSearch } from "./config.ts";
import { Client } from "@opensearch-project/opensearch";
import { embed } from "./ollama.ts";
import {
  QueryContainer,
  TermQuery,
} from "@opensearch-project/opensearch/api/_types/_common.query_dsl.js";
import { Property } from "@opensearch-project/opensearch/api/_types/_common.mapping.js";
import { IndexSettings } from "@opensearch-project/opensearch/api/_types/indices._common.js";

export const client = new Client({
  node: openSearch.node,
  ssl: {
    rejectUnauthorized: false,
  },
});

export async function getIndex(index: string) {
  return await client.indices.get({ index });
}

export async function indexExists(index: string) {
  return (await client.indices.exists({ index })).body;
}

export async function createIndex(
  index: string,
  properties: Record<string, Property>,
  indexOptions?: IndexSettings,
) {
  const request = {
    index,
    body: {
      settings: {
        index: indexOptions,
      },
      mappings: {
        properties,
      },
    },
  };
  return await client.indices.create(request);
}

export async function deleteIndex(index: string) {
  return await client.indices.delete({ index });
}

export async function addDocument(
  index: string,
  document: Record<string, unknown>,
) {
  return await client.index({
    index,
    body: document,
    refresh: true, // Force immediate refresh so new documents are visible to subsequent queries
  });
}

export async function updateDocument(
  index: string,
  id: string,
  document: Record<string, unknown>,
) {
  return await client.update({
    index,
    id,
    body: {
      doc: document,
    },
    refresh: true, // Force immediate refresh so updates are visible to subsequent queries
  });
}

export async function deleteDocument(index: string, id: string) {
  return await client.delete({
    index,
    id,
    refresh: true, // Force immediate refresh so deletion is visible to subsequent queries
  });
}

export async function getDocument(index: string, id: string) {
  return await client.get({
    index,
    id,
  });
}

export async function find(
  index: string,
  field: string,
  value: unknown,
  from = 0,
  size = 10,
) {
  // If field is "*", use match_all to get all documents
  if (field === "*") {
    return await client.search({
      index,
      from,
      size,
      body: {
        query: {
          match_all: {},
        },
      },
    });
  }

  return await client.search({
    index,
    from,
    size,
    body: {
      query: {
        term: {
          [field]: value as TermQuery,
        },
      },
    },
  });
}

export async function vectorSearch<D>(
  indexName: string,
  search: string,
  options: { size: number; k?: number; filter?: Record<string, TermQuery> } = {
    size: 2,
  },
) {
  const vector = await embed(search);

  const searchQuery: QueryContainer = {
    knn: {
      vector: {
        vector,
        k: options.k ?? options.size * 2,
      },
    },
  };

  if (options.filter) {
    const keys = Object.keys(options.filter);
    if (keys.length > 0) {
      searchQuery.term = Object.entries(options.filter).reduce<
        Record<string, TermQuery>
      >((acc, [key, value]) => {
        acc[key] = value;
        return acc;
      }, {});
    }
  }

  const query = {
    size: options.size,
    query: searchQuery,
  };
  const response = await client.search({
    index: indexName,
    body: query,
  });

  return response.body as D;
}
