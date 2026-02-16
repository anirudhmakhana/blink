import { z } from "zod";

export const widgetVizTypeSchema = z.enum(["table", "line", "bar", "kpi"]);

export const dashboardWidgetSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  question: z.string().min(1),
  sql: z.string().min(1),
  vizType: widgetVizTypeSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
});

export const dashboardSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  connection: z.string().min(1),
  widgets: z.array(dashboardWidgetSchema),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
});

export type WidgetVizType = z.infer<typeof widgetVizTypeSchema>;
export type DashboardWidget = z.infer<typeof dashboardWidgetSchema>;
export type Dashboard = z.infer<typeof dashboardSchema>;

export type DashboardSummary = {
  id: string;
  title: string;
  connection: string;
  widgetCount: number;
  updatedAt: string;
};
