import { printInfo } from "../lib/console.js";

export function printNotImplemented(commandName: string, milestone = "M1"): void {
  printInfo(`${commandName} is scaffolded but not implemented yet (${milestone}).`);
}
