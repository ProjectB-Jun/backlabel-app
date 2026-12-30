import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { JsonBlobStore } from "./blob-store";

/**
 * 폴더에서 읽기만 하는 저장소. 지어낸 자료로 화면을 볼 때 써요(내 컴퓨터와 화면 시험).
 * 배포에서는 쓰지 않아요. 고르는 곳은 index.ts의 `homeShelf()`예요.
 */
export function folderStore(dir: string): JsonBlobStore {
  return {
    async read<T>(pathname: string) {
      let file: string;
      try {
        file = await readFile(/* turbopackIgnore: true */ join(dir, pathname), "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
      return { value: JSON.parse(file) as T, etag: createHash("sha256").update(file).digest("hex") };
    },
    async write(pathname: string) {
      throw new Error(`읽기만 하는 저장소예요: ${pathname}`);
    },
  };
}
