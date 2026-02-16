export function printHeader(title: string): void {
  console.log(`\n${title}`);
}

export function printSuccess(message: string): void {
  console.log(`✓ ${message}`);
}

export function printWarning(message: string): void {
  console.warn(`! ${message}`);
}

export function printInfo(message: string): void {
  console.log(message);
}
