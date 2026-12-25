param(
    [Parameter(Mandatory = $true)][string]$OutputDir,
    [Parameter(Mandatory = $true)][string]$Extensions
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

public sealed class NenuxIconResult
{
    public int Width;
    public int Height;
    public byte[] Bytes;
}

public static class NenuxFileIcon
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct SHFILEINFO
    {
        public IntPtr hIcon;
        public int iIcon;
        public uint dwAttributes;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
        public string szDisplayName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 80)]
        public string szTypeName;
    }

    [ComImport]
    [Guid("46EB5926-582E-4017-9FDF-E8998DAA0950")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IImageList
    {
        [PreserveSig] int Add(IntPtr hbmImage, IntPtr hbmMask, out int pi);
        [PreserveSig] int ReplaceIcon(int i, IntPtr hicon, out int pi);
        [PreserveSig] int SetOverlayImage(int iImage, int iOverlay);
        [PreserveSig] int Replace(int i, IntPtr hbmImage, IntPtr hbmMask);
        [PreserveSig] int AddMasked(IntPtr hbmImage, uint crMask, out int pi);
        [PreserveSig] int Draw(IntPtr hdc, int i, int x, int y, int cx, int cy, uint flags);
        [PreserveSig] int Remove(int i);
        [PreserveSig] int GetIcon(int i, uint flags, out IntPtr picon);
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr SHGetFileInfo(string pszPath, uint dwFileAttributes, ref SHFILEINFO psfi, uint cbFileInfo, uint uFlags);

    [DllImport("shell32.dll")]
    private static extern int SHGetImageList(int iImageList, ref Guid riid, out IImageList ppv);

    [DllImport("user32.dll")]
    private static extern bool DestroyIcon(IntPtr hIcon);

    public static NenuxIconResult GetIconForType(string extension, int size)
    {
        if (string.IsNullOrEmpty(extension) || extension[0] != '.') return null;

        var info = new SHFILEINFO();
        // SHGFI_SYSICONINDEX + SHGFI_USEFILEATTRIBUTES: resolve by extension.
        IntPtr listHandle = SHGetFileInfo(
            "nenux-file" + extension,
            0x80,
            ref info,
            (uint)Marshal.SizeOf(info),
            0x4010);
        if (listHandle == IntPtr.Zero) return null;

        int listIndex = size >= 256 ? 4 : (size >= 96 ? 2 : 0);
        Guid iid = new Guid("46EB5926-582E-4017-9FDF-E8998DAA0950");
        IImageList list;
        int hr = SHGetImageList(listIndex, ref iid, out list);
        if (hr != 0 || list == null) return null;

        IntPtr hIcon;
        hr = list.GetIcon(info.iIcon, 0x1, out hIcon);
        if (hr != 0 || hIcon == IntPtr.Zero) return null;

        try
        {
            using (var icon = Icon.FromHandle(hIcon))
            using (var bitmap = icon.ToBitmap())
            {
                int minX = bitmap.Width;
                int minY = bitmap.Height;
                int maxX = -1;
                int maxY = -1;

                byte[] pixels = null;
                int stride = 0;
                BitmapData data = null;
                try
                {
                    data = bitmap.LockBits(
                        new Rectangle(0, 0, bitmap.Width, bitmap.Height),
                        ImageLockMode.ReadOnly,
                        PixelFormat.Format32bppArgb);
                    stride = data.Stride;
                    int length = Math.Abs(stride) * bitmap.Height;
                    pixels = new byte[length];
                    Marshal.Copy(data.Scan0, pixels, 0, length);
                }
                catch
                {
                    pixels = null;
                }
                finally
                {
                    if (data != null) bitmap.UnlockBits(data);
                }

                for (int y = 0; y < bitmap.Height; y++)
                {
                    for (int x = 0; x < bitmap.Width; x++)
                    {
                        bool visible = pixels != null
                            ? pixels[y * stride + x * 4 + 3] > 8
                            : bitmap.GetPixel(x, y).A > 8;
                        if (visible)
                        {
                            if (x < minX) minX = x;
                            if (y < minY) minY = y;
                            if (x > maxX) maxX = x;
                            if (y > maxY) maxY = y;
                        }
                    }
                }
                if (maxX < minX || maxY < minY)
                {
                    minX = 0; minY = 0; maxX = bitmap.Width - 1; maxY = bitmap.Height - 1;
                }
                var rect = new Rectangle(minX, minY, maxX - minX + 1, maxY - minY + 1);
                using (var cropped = bitmap.Clone(rect, bitmap.PixelFormat))
                using (var stream = new MemoryStream())
                {
                    cropped.Save(stream, ImageFormat.Png);
                    return new NenuxIconResult
                    {
                        Width = cropped.Width,
                        Height = cropped.Height,
                        Bytes = stream.ToArray()
                    };
                }
            }
        }
        finally
        {
            DestroyIcon(hIcon);
        }
    }
}
'@

$list = @(
    $Extensions.Split(',') |
        ForEach-Object { $_.Trim().ToLowerInvariant() } |
        Where-Object { $_ -match '^\.[a-z0-9]{1,10}$' } |
        Select-Object -Unique
)

New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null
$icons = [ordered]@{}
$errors = @()

foreach ($extension in $list) {
    $name = $extension.TrimStart('.')
    try {
        $result = [NenuxFileIcon]::GetIconForType($extension, 256)
        if ($null -eq $result) {
            $errors += [ordered]@{ extension = $extension; error = 'no-icon' }
            continue
        }
        $target = Join-Path $OutputDir ($name + '.png')
        [System.IO.File]::WriteAllBytes($target, $result.Bytes)
        $icons[$extension] = [ordered]@{
            width  = $result.Width
            height = $result.Height
            file   = $name + '.png'
        }
    } catch {
        $errors += [ordered]@{ extension = $extension; error = $_.Exception.Message }
    }
}

$manifest = [ordered]@{
    version     = 1
    generatedAt = (Get-Date).ToUniversalTime().ToString('o')
    requested   = $list
    icons       = $icons
    errors      = $errors
}

$manifestPath = Join-Path $OutputDir 'manifest.json'
[System.IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json -Depth 6 -Compress), [System.Text.Encoding]::UTF8)
$manifest | ConvertTo-Json -Depth 6 -Compress
