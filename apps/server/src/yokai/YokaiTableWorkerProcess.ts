import { YokaiTableDatabase } from "./YokaiTableDatabase.ts";
import type { YokaiTableRequest } from "./YokaiTableWorker.ts";

export function serveYokaiTableProcess(Database: typeof YokaiTableDatabase, host: NodeJS.Process) {
  host.once("message", (input: { filename: string; request: YokaiTableRequest }) => {
    let db: InstanceType<typeof YokaiTableDatabase> | undefined;
    try {
      db = new Database(input.filename);
      const value =
        input.request.type === "list"
          ? db.listWithCounts()
          : input.request.type === "catalog"
            ? db.list()
            : db.run(input.request.input);
      db.close();
      host.send?.({ ok: true, value }, () => host.disconnect());
    } catch (error) {
      try {
        db?.close();
      } catch {}
      host.send?.(
        {
          ok: false,
          message: String(error instanceof Error ? error.message : error).slice(0, 1000),
        },
        () => host.disconnect(),
      );
    }
  });
}

export function runYokaiTableWorkerProcess() {
  serveYokaiTableProcess(YokaiTableDatabase, process);
}
