import type { PoolClient } from "pg";
import { describe, expect, it } from "vitest";
import { beginWithTimeouts, setTransactionTimeouts } from "./transactionTimeouts";

function recordingClient() {
  const statements: string[] = [];
  const client = {
    query: async (text: string) => {
      statements.push(text);
      return { rows: [], rowCount: 0 };
    },
  };
  return { client: client as unknown as Pick<PoolClient, "query">, statements };
}

describe("beginWithTimeouts", () => {
  it("sends BEGIN and one transaction-local timeout statement as separate protocol messages", async () => {
    const { client, statements } = recordingClient();
    await beginWithTimeouts(client, "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    expect(statements).toEqual([
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
      "SELECT set_config('statement_timeout', '30s', true), set_config('lock_timeout', '5s', true), set_config('idle_in_transaction_session_timeout', '30s', true)",
    ]);
    for (const statement of statements) {
      expect(statement).not.toContain(";");
    }
  });

  it("applies all three timeouts without a BEGIN wrapper", async () => {
    const { client, statements } = recordingClient();
    await setTransactionTimeouts(client);
    expect(statements).toHaveLength(1);
    expect(statements[0]).toMatch(/^SELECT set_config\('statement_timeout', '30s', true\)/);
  });
});
