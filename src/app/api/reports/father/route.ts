import { NextResponse } from 'next/server';
import db from '@/lib/db';

type FatherReportRow = {
  category_name: string;
  date: string;
  description: string;
  amount: string | number;
};

type FatherReportGroup = {
  items: FatherReportRow[];
  total: number;
};

type FatherGroupedData = Record<string, FatherReportGroup>;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const month = searchParams.get('month') || new Date().toISOString().slice(0, 7);
console.log('Fetching Father Report for month:', month);
    const query = `
      SELECT c.name AS category_name, t.date, t.description, t.amount
      FROM transactions t
      JOIN categories c ON t.category_id = c.id
      WHERE c.is_shared_with_father = TRUE 
        AND t.type = 'expense'
        AND TO_CHAR(t.date, 'YYYY-MM') = $1
      ORDER BY c.name, t.date DESC;
    `;

    const result = await db.query(query, [month]);

    const groupedData: FatherGroupedData = result.rows.reduce<FatherGroupedData>((acc, row) => {
      if (!acc[row.category_name]) {
        acc[row.category_name] = { items: [], total: 0 };
      }

      acc[row.category_name].items.push(row);
      acc[row.category_name].total += Number(row.amount);

      return acc;
    }, {});

    return NextResponse.json({ success: true, month, data: groupedData }, { status: 200 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}