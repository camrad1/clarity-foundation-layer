import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { isReportingTimeout, reportingReadOptions } from "./lib/reporting-query-policy";
import { isTransientNetworkError } from "./lib/nav-diagnostics";

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // Transient reads (dropped connection, 429/5xx, cold-start timeout)
        // retry automatically instead of surfacing as a page failure.
        retry: (failureCount, error) => failureCount < 2 && !isReportingTimeout(error) && isTransientNetworkError(error),
        retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
        refetchOnWindowFocus: false,
      },
    },
  });

  for (const name of ["wh_sales_summary", "wh_sales_headlines", "wh_sales_trend", "wh_current_occupancy", "wh_flash_report", "ga4_daily_totals", "ga4_daily_series", "ga4_health", "ga4_coverage", "gsc_api_coverage", "gsc_api_daily_totals", "gsc_daily_totals"]) {
    queryClient.setQueryDefaults([name], reportingReadOptions);
  }

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
  });

  return router;
};
