// #1194: o mínimo de um armazenamento S3 para a fumaça: o balde existe e está vazio. O seed cita arquivos que não existem, e o servidor trata arquivo ausente.
import { createServer } from "node:http";

createServer((pedido, resposta) => {
  const [, , chave] = new URL(pedido.url, "http://x").pathname.split("/");
  pedido.resume();
  if (!chave && pedido.method === "GET") return resposta.end('<?xml version="1.0"?><ListBucketResult><IsTruncated>false</IsTruncated><KeyCount>0</KeyCount></ListBucketResult>');
  if (chave && pedido.method !== "PUT" && pedido.method !== "DELETE") {
    resposta.statusCode = 404;
    return resposta.end(pedido.method === "HEAD" ? undefined : "<Error><Code>NoSuchKey</Code></Error>");
  }
  resposta.end();
}).listen(Number(process.argv[2]), "127.0.0.1");
