// Pure TypeScript Windows PE32+ (x86-64) GUI Desktop Application Launcher Builder
// Produces a valid Windows 64-bit GUI executable (Covenant-Cyber.exe, Subsystem=2 WINDOWS_GUI)
// with zero console window. Launches Covenant-Cyber in a dedicated Windows desktop window
// via Microsoft Edge App Mode (msedge.exe --app=<URL>) with fallback to the default browser.

export interface WindowsExeOptions {
  workstationName?: string;
  workstationUrl?: string;
  generatedBy?: string;
  generatedAt?: string;
  databaseBackend?: string;
  accessMode?: string;
  caseCount?: number;
  personnelCount?: number;
}

function writeAsciiZ(buf: Buffer, offset: number, text: string): number {
  const bytes = Buffer.from(text, 'ascii');
  bytes.copy(buf, offset);
  buf[offset + bytes.length] = 0;
  return offset + bytes.length + 1;
}

export function computePeCheckSum(buf: Buffer, checkSumOffset: number): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i += 2) {
    if (i === checkSumOffset || i === checkSumOffset + 2) {
      continue;
    }
    const lo = buf[i];
    const hi = i + 1 < buf.length ? buf[i + 1] : 0;
    sum += lo | (hi << 8);
    sum = (sum & 0xffff) + (sum >>> 16);
  }
  sum = (sum & 0xffff) + (sum >>> 16);
  return (sum + buf.length) >>> 0;
}

export function buildWindowsSentinelExe(opts: WindowsExeOptions = {}): Buffer {
  const rawUrl = (opts.workstationUrl ?? 'http://localhost:3000').trim();
  const safeUrl = /^https?:\/\//i.test(rawUrl)
    ? rawUrl.replace(/["\r\n\0]/g, '').slice(0, 240)
    : 'http://localhost:3000';

  const strOpen = 'open';
  const strEdge = 'msedge.exe';
  const strEdgeArgs = `--app=${safeUrl} --window-size=1440,900`;
  const strUrl = safeUrl;

  // Fixed section file layout (FileAlignment = 0x200, SectionAlignment = 0x1000)
  // 0x000..0x400 : PE Headers (DOS + Stub + COFF + Optional + 4 Section Headers)
  // 0x400..0x600 : .text  (RVA 0x1000)
  // 0x600..0xa00 : .rdata (RVA 0x2000)
  // 0xa00..0xc00 : .idata (RVA 0x3000)
  // 0xc00..0xe00 : .reloc (RVA 0x4000)
  const totalSize = 0xe00;
  const buf = Buffer.alloc(totalSize, 0);

  // 1. DOS Header (64 bytes) + Standard DOS Stub (0x40..0x7f)
  buf.write('MZ', 0x00, 'ascii');
  buf.writeUInt16LE(0x0090, 0x02);
  buf.writeUInt16LE(0x0003, 0x04);
  buf.writeUInt16LE(0x0004, 0x08);
  buf.writeUInt16LE(0xffff, 0x0c);
  buf.writeUInt16LE(0x00b8, 0x10);
  buf.writeUInt16LE(0x0040, 0x18);
  buf.writeUInt32LE(0x0080, 0x3c); // e_lfanew -> PE signature at 0x80

  const dosStubCode = Buffer.from([
    0x0e, 0x1f, 0xba, 0x0e, 0x00, 0xb4, 0x09, 0xcd, 0x21, 0xb8, 0x01, 0x4c, 0xcd, 0x21,
  ]);
  dosStubCode.copy(buf, 0x40);
  buf.write('This program cannot be run in DOS mode.\r\r\n$', 0x4e, 'ascii');

  // 2. PE Signature & COFF Header at 0x80
  buf.write('PE\0\0', 0x80, 'ascii');
  buf.writeUInt16LE(0x8664, 0x84); // Machine: IMAGE_FILE_MACHINE_AMD64
  buf.writeUInt16LE(4, 0x86); // NumberOfSections (.text, .rdata, .idata, .reloc)
  buf.writeUInt32LE(Math.floor(Date.now() / 1000), 0x88); // TimeDateStamp
  buf.writeUInt32LE(0, 0x8c);
  buf.writeUInt32LE(0, 0x90);
  buf.writeUInt16LE(0x00f0, 0x94); // SizeOfOptionalHeader (240 for PE32+)
  buf.writeUInt16LE(0x0022, 0x96); // Characteristics: EXECUTABLE_IMAGE | LARGE_ADDRESS_AWARE

  // 3. Optional Header (PE32+) at 0x98..0x187
  const opt = 0x98;
  buf.writeUInt16LE(0x020b, opt + 0x00); // Magic: PE32+
  buf.writeUInt8(14, opt + 0x02); // MajorLinkerVersion
  buf.writeUInt8(0, opt + 0x03); // MinorLinkerVersion
  buf.writeUInt32LE(0x200, opt + 0x04); // SizeOfCode
  buf.writeUInt32LE(0x800, opt + 0x08); // SizeOfInitializedData
  buf.writeUInt32LE(0, opt + 0x0c); // SizeOfUninitializedData
  buf.writeUInt32LE(0x1000, opt + 0x10); // AddressOfEntryPoint (.text)
  buf.writeUInt32LE(0x1000, opt + 0x14); // BaseOfCode
  buf.writeBigUInt64LE(BigInt(0x140000000), opt + 0x18); // ImageBase
  buf.writeUInt32LE(0x1000, opt + 0x20); // SectionAlignment
  buf.writeUInt32LE(0x200, opt + 0x24); // FileAlignment
  buf.writeUInt16LE(6, opt + 0x28); // MajorOperatingSystemVersion
  buf.writeUInt16LE(0, opt + 0x2a); // MinorOperatingSystemVersion
  buf.writeUInt16LE(1, opt + 0x2c); // MajorImageVersion
  buf.writeUInt16LE(0, opt + 0x2e); // MinorImageVersion
  buf.writeUInt16LE(6, opt + 0x30); // MajorSubsystemVersion
  buf.writeUInt16LE(0, opt + 0x32); // MinorSubsystemVersion
  buf.writeUInt32LE(0, opt + 0x34); // Win32VersionValue
  buf.writeUInt32LE(0x5000, opt + 0x38); // SizeOfImage
  buf.writeUInt32LE(0x400, opt + 0x3c); // SizeOfHeaders
  buf.writeUInt32LE(0, opt + 0x40); // CheckSum (computed below)
  buf.writeUInt16LE(2, opt + 0x44); // Subsystem: IMAGE_SUBSYSTEM_WINDOWS_GUI (No Console Window)
  buf.writeUInt16LE(0x8160, opt + 0x46); // DllCharacteristics: HIGH_ENTROPY_VA | DYNAMIC_BASE | NX_COMPAT | TERMINAL_SERVER_AWARE
  buf.writeBigUInt64LE(BigInt(0x100000), opt + 0x48);
  buf.writeBigUInt64LE(BigInt(0x1000), opt + 0x50);
  buf.writeBigUInt64LE(BigInt(0x100000), opt + 0x58);
  buf.writeBigUInt64LE(BigInt(0x1000), opt + 0x60);
  buf.writeUInt32LE(0, opt + 0x68);
  buf.writeUInt32LE(16, opt + 0x6c);

  // DataDirectory starts at opt + 0x70 (= 0x108)
  const dataDir = opt + 0x70;
  // Directory 1: Import Table (2 DLL descriptors + 1 null = 60 bytes)
  buf.writeUInt32LE(0x3000, dataDir + 8);
  buf.writeUInt32LE(60, dataDir + 12);
  // Directory 5: Base Relocation Table
  buf.writeUInt32LE(0x4000, dataDir + 5 * 8);
  buf.writeUInt32LE(12, dataDir + 5 * 8 + 4);
  // Directory 12: IAT (0x3060..0x307f = 32 bytes)
  buf.writeUInt32LE(0x3060, dataDir + 12 * 8);
  buf.writeUInt32LE(32, dataDir + 12 * 8 + 4);

  const writeSectionHeader = (
    idx: number,
    name: string,
    virtualSize: number,
    virtualAddress: number,
    rawSize: number,
    rawOffset: number,
    characteristics: number
  ) => {
    const off = 0x188 + idx * 40;
    buf.write(name.slice(0, 8), off, 'ascii');
    buf.writeUInt32LE(virtualSize, off + 8);
    buf.writeUInt32LE(virtualAddress, off + 12);
    buf.writeUInt32LE(rawSize, off + 16);
    buf.writeUInt32LE(rawOffset, off + 20);
    buf.writeUInt32LE(characteristics, off + 36);
  };

  // 4. Populate .idata at 0xa00 (RVA 0x3000)
  // 0x3000..0x303b : 3 Import Descriptors (kernel32.dll, shell32.dll, null) = 60 bytes
  // 0x3040..0x304f : ILT for kernel32.dll ([ExitProcess, 0])
  // 0x3050..0x305f : ILT for shell32.dll  ([ShellExecuteA, 0])
  // 0x3060..0x306f : IAT for kernel32.dll ([ExitProcess, 0])
  // 0x3070..0x307f : IAT for shell32.dll  ([ShellExecuteA, 0])
  const idataOff = 0xa00;
  const idataRva = 0x3000;
  const iltKernelRva = idataRva + 0x40; // 0x3040
  const iltShellRva = idataRva + 0x50; // 0x3050
  const iatKernelRva = idataRva + 0x60; // 0x3060
  const iatShellRva = idataRva + 0x70; // 0x3070

  let cursor = idataOff + 0x80;
  const hintExitProcessRva = idataRva + (cursor - idataOff);
  buf.writeUInt16LE(0, cursor);
  cursor = writeAsciiZ(buf, cursor + 2, 'ExitProcess');
  if (cursor % 2 !== 0) cursor += 1;

  const hintShellExecuteARva = idataRva + (cursor - idataOff);
  buf.writeUInt16LE(0, cursor);
  cursor = writeAsciiZ(buf, cursor + 2, 'ShellExecuteA');
  if (cursor % 2 !== 0) cursor += 1;

  const kernelDllNameRva = idataRva + (cursor - idataOff);
  cursor = writeAsciiZ(buf, cursor, 'kernel32.dll');

  const shellDllNameRva = idataRva + (cursor - idataOff);
  cursor = writeAsciiZ(buf, cursor, 'shell32.dll');

  const idataVirtualSize = cursor - idataOff;

  // Descriptor 0: kernel32.dll
  buf.writeUInt32LE(iltKernelRva, idataOff + 0);
  buf.writeUInt32LE(kernelDllNameRva, idataOff + 12);
  buf.writeUInt32LE(iatKernelRva, idataOff + 16);

  // Descriptor 1: shell32.dll
  buf.writeUInt32LE(iltShellRva, idataOff + 20);
  buf.writeUInt32LE(shellDllNameRva, idataOff + 32);
  buf.writeUInt32LE(iatShellRva, idataOff + 36);

  // Thunks
  buf.writeBigUInt64LE(BigInt(hintExitProcessRva), idataOff + 0x40);
  buf.writeBigUInt64LE(BigInt(hintExitProcessRva), idataOff + 0x60);
  buf.writeBigUInt64LE(BigInt(hintShellExecuteARva), idataOff + 0x50);
  buf.writeBigUInt64LE(BigInt(hintShellExecuteARva), idataOff + 0x70);

  // 5. Populate .rdata at 0x600 (RVA 0x2000)
  const rdataOff = 0x600;
  const rdataRva = 0x2000;
  let rCursor = rdataOff;

  const strOpenRva = rdataRva + (rCursor - rdataOff);
  rCursor = writeAsciiZ(buf, rCursor, strOpen);

  const strEdgeRva = rdataRva + (rCursor - rdataOff);
  rCursor = writeAsciiZ(buf, rCursor, strEdge);

  const strEdgeArgsRva = rdataRva + (rCursor - rdataOff);
  rCursor = writeAsciiZ(buf, rCursor, strEdgeArgs);

  const strUrlRva = rdataRva + (rCursor - rdataOff);
  writeAsciiZ(buf, rCursor, strUrl);

  // Genuine 64-bit pointer at .rdata + 0x3f8 for ASLR DIR64 relocation
  const relocTargetOffset = 0x3f8;
  buf.writeBigUInt64LE(BigInt(0x140002000), rdataOff + relocTargetOffset);

  // 6. Populate .reloc at 0xc00 (RVA 0x4000)
  buf.writeUInt32LE(0x2000, 0xc00);
  buf.writeUInt32LE(12, 0xc04);
  buf.writeUInt16LE((0x0a << 12) | relocTargetOffset, 0xc08);
  buf.writeUInt16LE(0, 0xc0a);

  // 7. Populate .text at 0x400 (RVA 0x1000)
  const textOff = 0x400;
  let ip = 0;
  const emitBytes = (...bytes: number[]) => {
    for (const b of bytes) {
      buf[textOff + ip] = b & 0xff;
      ip += 1;
    }
  };
  const emitInt32LE = (val: number) => {
    buf.writeInt32LE(val, textOff + ip);
    ip += 4;
  };

  // sub rsp, 0x38 (Win64 ABI 16-byte stack alignment + shadow space + 5th/6th args)
  emitBytes(0x48, 0x83, 0xec, 0x38);

  // Call 1: ShellExecuteA(NULL, "open", "msedge.exe", "--app=<URL> --window-size=1440,900", NULL, 1)
  emitBytes(0x31, 0xc9); // xor ecx, ecx (hwnd = NULL)
  emitBytes(0x48, 0x8d, 0x15); // lea rdx, [rip + disp(strOpen)]
  emitInt32LE(strOpenRva - (0x1000 + ip + 4));
  emitBytes(0x4c, 0x8d, 0x05); // lea r8, [rip + disp(strEdge)]
  emitInt32LE(strEdgeRva - (0x1000 + ip + 4));
  emitBytes(0x4c, 0x8d, 0x0d); // lea r9, [rip + disp(strEdgeArgs)]
  emitInt32LE(strEdgeArgsRva - (0x1000 + ip + 4));
  emitBytes(0x48, 0xc7, 0x44, 0x24, 0x20, 0x00, 0x00, 0x00, 0x00); // mov qword ptr [rsp+0x20], 0
  emitBytes(0xc7, 0x44, 0x24, 0x28, 0x01, 0x00, 0x00, 0x00); // mov dword ptr [rsp+0x28], 1 (SW_SHOWNORMAL)
  emitBytes(0xff, 0x15); // call qword ptr [rip + disp(ShellExecuteA)]
  emitInt32LE(iatShellRva - (0x1000 + ip + 4));

  // If HINSTANCE > 32, Edge App Mode launched cleanly -> skip fallback
  emitBytes(0x48, 0x83, 0xf8, 0x20); // cmp rax, 32
  emitBytes(0x77); // ja rel8 -> patched below
  const jaDispOffset = ip;
  emitBytes(0x00);

  // Fallback Call 2: ShellExecuteA(NULL, "open", "<URL>", NULL, NULL, 1)
  emitBytes(0x31, 0xc9); // xor ecx, ecx
  emitBytes(0x48, 0x8d, 0x15); // lea rdx, [rip + disp(strOpen)]
  emitInt32LE(strOpenRva - (0x1000 + ip + 4));
  emitBytes(0x4c, 0x8d, 0x05); // lea r8, [rip + disp(strUrl)]
  emitInt32LE(strUrlRva - (0x1000 + ip + 4));
  emitBytes(0x45, 0x31, 0xc9); // xor r9d, r9d (lpParameters = NULL)
  emitBytes(0x48, 0xc7, 0x44, 0x24, 0x20, 0x00, 0x00, 0x00, 0x00);
  emitBytes(0xc7, 0x44, 0x24, 0x28, 0x01, 0x00, 0x00, 0x00);
  emitBytes(0xff, 0x15); // call qword ptr [rip + disp(ShellExecuteA)]
  emitInt32LE(iatShellRva - (0x1000 + ip + 4));

  // Patch ja rel8 target to ExitProcess
  buf[textOff + jaDispOffset] = (ip - (jaDispOffset + 1)) & 0xff;

  // ExitProcess(0)
  emitBytes(0x31, 0xc9);
  emitBytes(0xff, 0x15);
  emitInt32LE(iatKernelRva - (0x1000 + ip + 4));

  // add rsp, 0x38; ret
  emitBytes(0x48, 0x83, 0xc4, 0x38);
  emitBytes(0xc3);

  // Write exact section headers
  writeSectionHeader(0, '.text', ip, 0x1000, 0x200, 0x400, 0x60000020);
  writeSectionHeader(1, '.rdata', 0x400, 0x2000, 0x400, 0x600, 0x40000040);
  writeSectionHeader(2, '.idata', idataVirtualSize, 0x3000, 0x200, 0xa00, 0xc0000040);
  writeSectionHeader(3, '.reloc', 12, 0x4000, 0x200, 0xc00, 0x42000040);

  // Compute and stamp PE CheckSum at opt + 0x40 (0xd8)
  const checksum = computePeCheckSum(buf, opt + 0x40);
  buf.writeUInt32LE(checksum, opt + 0x40);

  return buf;
}
