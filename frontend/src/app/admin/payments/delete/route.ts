import { handleCorrection } from "../correction-handler";

export async function POST(request: Request) {
  return handleCorrection(request, "delete");
}
