import { useLocalSearchParams } from "expo-router";

import type { CategoryKind } from "@/domain/entities/category";
import { CategoryFormScreen } from "@/features/categories/screens/CategoryFormScreen";

export default function CategoryRoute() {
  const { id, kind } = useLocalSearchParams<{ id: string; kind?: CategoryKind }>();
  return <CategoryFormScreen id={id} kind={kind} />;
}
