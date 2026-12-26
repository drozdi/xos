<?php

namespace Explorer\Service;

use Main\Entity\User;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

class ExplorerThumbService
{
    private const WIDTHS = [120, 240, 480];

    public function __construct(
        private readonly ExplorerManager $manager,
        #[Autowire('%kernel.project_dir%')]
        private readonly string $projectDir,
    ) {
    }

    /**
     * @return array{bytes: string, mime: string, etag: string}
     */
    public function render(User $user, string $path, int $width): array
    {
        if (!in_array($width, self::WIDTHS, true)) {
            throw new \InvalidArgumentException('Unsupported thumb width');
        }

        $info = $this->manager->info($user, $path);
        if ('folder' === ($info['type'] ?? '')) {
            throw new \InvalidArgumentException('Cannot thumbnail a folder');
        }

        $size = (int) ($info['size'] ?? 0);
        $mtime = (string) ($info['modifiedAt'] ?? $info['modified'] ?? '');
        $etag = '"'.sha1($path.'|'.$size.'|'.$mtime.'|'.$width).'"';
        $cacheFile = $this->cacheDir().'/'.sha1($etag).'.webp';
        $jpegCache = $this->cacheDir().'/'.sha1($etag).'.jpg';
        if (is_file($cacheFile)) {
            $bytes = file_get_contents($cacheFile);
            if (false !== $bytes) {
                return ['bytes' => $bytes, 'mime' => 'image/webp', 'etag' => $etag];
            }
        }
        if (is_file($jpegCache)) {
            $bytes = file_get_contents($jpegCache);
            if (false !== $bytes) {
                return ['bytes' => $bytes, 'mime' => 'image/jpeg', 'etag' => $etag];
            }
        }

        $source = $this->readSource($user, $path, $width);
        $rendered = $this->resize($source, $width);
        $bytes = $rendered['bytes'];
        $mime = $rendered['mime'];
        if ('image/webp' !== $mime) {
            $cacheFile = $this->cacheDir().'/'.sha1($etag).'.jpg';
        }
        if (!is_dir($this->cacheDir()) && !mkdir($this->cacheDir(), 0775, true) && !is_dir($this->cacheDir())) {
            throw new \RuntimeException('Unable to create thumb cache');
        }
        file_put_contents($cacheFile, $bytes);

        return ['bytes' => $bytes, 'mime' => $mime, 'etag' => $etag];
    }

    private function cacheDir(): string
    {
        return $this->projectDir.'/var/thumbs';
    }

    private function readSource(User $user, string $path, int $width): string
    {
        try {
            $absolute = $this->manager->resolveAbsolutePath($user, $path);
            $bytes = file_get_contents($absolute);
            if (false !== $bytes) {
                return $bytes;
            }
        } catch (\Throwable) {
            // Remote disks fall through to the download stream.
        }

        $preview = $this->manager->previewBytes($user, $path, $width);
        if (null !== $preview) {
            return $preview;
        }

        return $this->manager->readContents($user, $path);
    }

    /** @return array{bytes: string, mime: string} */
    private function resize(string $source, int $width): array
    {
        if (!function_exists('imagecreatefromstring')) {
            throw new \RuntimeException('GD extension is required for thumbnails');
        }
        $image = @imagecreatefromstring($source);
        if (false === $image) {
            throw new \InvalidArgumentException('File is not an image');
        }
        $srcW = imagesx($image);
        $srcH = imagesy($image);
        $dstW = min($width, max(1, $srcW));
        $dstH = max(1, (int) round($srcH * ($dstW / max(1, $srcW))));
        $dst = imagecreatetruecolor($dstW, $dstH);
        imagealphablending($dst, false);
        imagesavealpha($dst, true);
        imagecopyresampled($dst, $image, 0, 0, 0, 0, $dstW, $dstH, $srcW, $srcH);
        ob_start();
        $mime = 'image/jpeg';
        if (function_exists('imagewebp')) {
            imagewebp($dst, null, 78);
            $mime = 'image/webp';
        } else {
            imagejpeg($dst, null, 82);
        }
        $bytes = (string) ob_get_clean();
        imagedestroy($image);
        imagedestroy($dst);

        return ['bytes' => $bytes, 'mime' => $mime];
    }
}
