import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, test } from "vitest";
import { ProductList } from "../src/features";
import { server } from "./server";

// Mesma configuração de cache do app real (main.tsx).
function renderWithClient(ui: React.ReactNode) {
  const qc = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        staleTime: 5 * 60_000,
      },
    },
  });
  return {
    qc,
    ...render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>),
  };
}

describe("cache do catálogo", () => {
  test("invalidateQueries força refetch mesmo com staleTime alto (coerência de estoque)", async () => {
    let calls = 0;
    server.use(
      http.get("/products", () => {
        calls += 1;
        return HttpResponse.json({
          items: [
            {
              id: "p1",
              name: "Capinha X",
              priceCents: 5000,
              stock: calls === 1 ? 3 : 1,
              imageUrl: null,
            },
          ],
          page: 1,
          limit: 12,
          total: 1,
          hasNext: false,
        });
      }),
    );

    const { qc } = renderWithClient(
      <ProductList selectedId={null} onSelect={() => {}} />,
    );
    await screen.findByText("3 em estoque");
    expect(calls).toBe(1);

    await qc.invalidateQueries({ queryKey: ["products"] });

    await screen.findByText("1 em estoque"); // refetch apesar do staleTime
    expect(calls).toBe(2);
  });

  test("refetch por foco/reconexão está desligado nos defaults", () => {
    const { qc } = renderWithClient(
      <ProductList selectedId={null} onSelect={() => {}} />,
    );
    const defaults = qc.getDefaultOptions().queries;
    expect(defaults?.refetchOnWindowFocus).toBe(false);
    expect(defaults?.refetchOnReconnect).toBe(false);
  });
});
