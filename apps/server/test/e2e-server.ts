import { createFormdServer } from "../src/server";
import { createMemoryStore } from "./memory-store";

const instance = await createFormdServer(createMemoryStore(), ["http://127.0.0.1:5174"]);
instance.server.listen(3002, "127.0.0.1");
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    void instance.close().catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
  });
