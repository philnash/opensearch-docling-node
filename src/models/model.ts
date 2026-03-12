import { IndexSettings } from "@opensearch-project/opensearch/api/_types/indices._common.js";
import {
  createIndex,
  indexExists,
  addDocument,
  updateDocument,
  deleteDocument,
  getDocument,
  find,
} from "../opensearch.ts";
import { Property } from "@opensearch-project/opensearch/api/_types/_common.mapping.js";

interface ModelConstructor<T> {
  indexName: string;
  properties: Record<string, Property>;
  indexSettings: IndexSettings;
  new (): T;
}

export abstract class Model<T extends Record<string, unknown>> {
  static indexName: string;
  static properties: Record<string, Property>;
  static indexSettings: IndexSettings;

  static async init<M extends Model<Record<string, unknown>>>(
    this: ModelConstructor<M>,
  ): Promise<M> {
    if (!(await indexExists(this.indexName))) {
      await createIndex(this.indexName, this.properties, this.indexSettings);
    }
    return new this();
  }

  async add(document: T) {
    const constructor = this.constructor as ModelConstructor<Model<T>>;
    return await addDocument(constructor.indexName, document);
  }

  async update(id: string, document: T) {
    const constructor = this.constructor as ModelConstructor<Model<T>>;
    return await updateDocument(constructor.indexName, id, document);
  }

  async delete(id: string) {
    const constructor = this.constructor as ModelConstructor<Model<T>>;
    return await deleteDocument(constructor.indexName, id);
  }

  async get(id: string) {
    const constructor = this.constructor as ModelConstructor<Model<T>>;
    const response = await getDocument(constructor.indexName, id);
    return response.body.fields;
  }

  async find(field: string, value: unknown, from = 0, size = 10) {
    const constructor = this.constructor as ModelConstructor<Model<T>>;
    const response = await find(
      constructor.indexName,
      field,
      value,
      from,
      size,
    );
    const total =
      typeof response.body.hits.total === "number"
        ? response.body.hits.total
        : (response.body.hits.total?.value ?? 0);
    return {
      hits: response.body.hits.hits,
      total,
    };
  }
}
