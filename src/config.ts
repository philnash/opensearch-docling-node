import * as z from "zod";
import { env } from "node:process";

const configSchema = z.object({
  PORT: z.coerce.number().default(3000),
  OS_HOST: z.string().default("localhost"),
  OS_PROTOCOL: z.string().default("http"),
  OS_PORT: z.string().default("9200"),
  OS_USERNAME: z.string().default("admin"),
  OS_PASSWORD: z.string(),
  DOCLING_HOST: z.string().default("localhost"),
  DOCLING_PORT: z.string().default("5001"),
});

const parsedConfig = configSchema.parse(env);

export const port = parsedConfig.PORT;

const encodedPassword = encodeURIComponent(parsedConfig.OS_PASSWORD);
const node = `${parsedConfig.OS_PROTOCOL}://${parsedConfig.OS_USERNAME}:${encodedPassword}@${parsedConfig.OS_HOST}:${parsedConfig.OS_PORT}`;

export const doclingConfig = {
  host: parsedConfig.DOCLING_HOST,
  port: parsedConfig.DOCLING_PORT,
};

export const openSearch = { node };
