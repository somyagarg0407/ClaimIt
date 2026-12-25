const zlib = require("zlib");

const COMPRESSION_THRESHOLD_BYTES = 1024;
const COMPRESSIBLE_TYPE_RE =
  /(?:^text\/|application\/json|application\/javascript|image\/svg\+xml)/i;

function selectEncoding(acceptEncodingHeader) {
  if (typeof acceptEncodingHeader !== "string" || !acceptEncodingHeader.trim()) {
    return null;
  }

  const parts = acceptEncodingHeader
    .toLowerCase()
    .split(",")
    .map((token) => {
      const [nameRaw, ...params] = token.trim().split(";");
      const name = (nameRaw || "").trim();
      let q = 1;
      for (const p of params) {
        const m = p.trim().match(/^q=([0-9.]+)$/);
        if (m) q = Number(m[1]);
      }
      return { name, q };
    })
    .filter((entry) => entry.name && entry.q > 0);

  const supportsBr = parts.some((p) => p.name === "br" || p.name === "*");
  const supportsGzip = parts.some((p) => p.name === "gzip" || p.name === "*");
  if (supportsBr) return "br";
  if (supportsGzip) return "gzip";
  return null;
}

function isCompressibleResponse(req, res) {
  if (req.method === "HEAD") return false;
  if (req.headers["x-no-compression"]) return false;
  if (res.statusCode === 204 || res.statusCode === 304) return false;
  if (res.getHeader("Content-Encoding")) return false;

  const cacheControl = String(res.getHeader("Cache-Control") || "");
  if (/\bno-transform\b/i.test(cacheControl)) return false;

  const contentType = String(res.getHeader("Content-Type") || "");
  return COMPRESSIBLE_TYPE_RE.test(contentType);
}

function compressionMiddleware(req, res, next) {
  const encoding = selectEncoding(req.headers["accept-encoding"]);
  res.vary("Accept-Encoding");
  if (!encoding) {
    return next();
  }

  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);

  let compressor = null;
  let bypass = false;
  let bufferedChunks = [];
  let bufferedBytes = 0;

  function startCompression() {
    res.removeHeader("Content-Length");
    res.setHeader("Content-Encoding", encoding);
    compressor =
      encoding === "br"
        ? zlib.createBrotliCompress({
            params: {
              [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
            },
          })
        : zlib.createGzip({ level: 6 });

    compressor.on("data", (compressedChunk) => {
      origWrite(compressedChunk);
    });
    compressor.on("end", () => {
      origEnd();
    });
    compressor.on("error", () => {
      bypass = true;
      origEnd();
    });

    for (const chunk of bufferedChunks) {
      compressor.write(chunk);
    }
    bufferedChunks = [];
  }

  res.write = function compressedWrite(chunk, enc, cb) {
    if (bypass) {
      return origWrite(chunk, enc, cb);
    }
    if (compressor) {
      return compressor.write(chunk, enc, cb);
    }
    if (!isCompressibleResponse(req, res)) {
      bypass = true;
      return origWrite(chunk, enc, cb);
    }

    const buf = Buffer.isBuffer(chunk)
      ? chunk
      : Buffer.from(String(chunk), typeof enc === "string" ? enc : "utf8");
    bufferedChunks.push(buf);
    bufferedBytes += buf.length;

    if (bufferedBytes >= COMPRESSION_THRESHOLD_BYTES) {
      startCompression();
    }
    if (typeof cb === "function") cb();
    return true;
  };

  res.end = function compressedEnd(chunk, enc, cb) {
    if (typeof chunk === "function") {
      cb = chunk;
      chunk = undefined;
      enc = undefined;
    } else if (typeof enc === "function") {
      cb = enc;
      enc = undefined;
    }

    if (bypass) {
      return origEnd(chunk, enc, cb);
    }

    if (chunk !== undefined && chunk !== null) {
      const buf = Buffer.isBuffer(chunk)
        ? chunk
        : Buffer.from(String(chunk), typeof enc === "string" ? enc : "utf8");
      bufferedChunks.push(buf);
      bufferedBytes += buf.length;
    }

    if (!compressor) {
      if (!isCompressibleResponse(req, res) || bufferedBytes < COMPRESSION_THRESHOLD_BYTES) {
        bypass = true;
        if (bufferedChunks.length === 0) {
          return origEnd(cb);
        }
        const combined =
          bufferedChunks.length === 1
            ? bufferedChunks[0]
            : Buffer.concat(bufferedChunks);
        bufferedChunks = [];
        return origEnd(combined, cb);
      }

      const combined =
        bufferedChunks.length === 1
          ? bufferedChunks[0]
          : Buffer.concat(bufferedChunks);
      bufferedChunks = [];

      const compressAsync =
        encoding === "br"
          ? (input, done) =>
              zlib.brotliCompress(
                input,
                { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } },
                done
              )
          : (input, done) => zlib.gzip(input, { level: 6 }, done);

      compressAsync(combined, (err, compressedBuf) => {
        if (err || !compressedBuf) {
          return origEnd(combined, cb);
        }
        res.removeHeader("Content-Length");
        res.setHeader("Content-Encoding", encoding);
        res.setHeader("Content-Length", compressedBuf.length);
        return origEnd(compressedBuf, cb);
      });
      return res;
    }

    if (bufferedChunks.length > 0) {
      for (const c of bufferedChunks) {
        compressor.write(c);
      }
      bufferedChunks = [];
    }
    if (typeof cb === "function") {
      compressor.once("end", cb);
    }
    compressor.end();
    return res;
  };

  return next();
}

module.exports = compressionMiddleware;
module.exports._internal = {
  COMPRESSION_THRESHOLD_BYTES,
  selectEncoding,
  isCompressibleResponse,
};
