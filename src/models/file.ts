import { IndexSettings } from "@opensearch-project/opensearch/api/_types/indices._common.js";
import { Property } from "@opensearch-project/opensearch/api/_types/_common.mapping.js";
import { Model } from "./model.ts";

interface FileDocument extends Record<string, unknown> {
  name: string;
  source: string;
  mimetype: string;
}

export class File extends Model<FileDocument> {
  static indexName = "files";

  static properties: Record<string, Property> = {
    name: { type: "keyword" },
    source: { type: "keyword" },
    mimetype: { type: "keyword" },
  };

  static indexSettings: IndexSettings = {
    number_of_shards: 1,
    number_of_replicas: 0,
  };
}
