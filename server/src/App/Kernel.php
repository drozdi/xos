<?php

namespace App;

require_once dirname(__DIR__).'/IncCom/bcmath-polyfill.php';

use Symfony\Bundle\FrameworkBundle\Kernel\MicroKernelTrait;
use Symfony\Component\HttpKernel\Kernel as BaseKernel;
use Symfony\Component\Routing\Loader\Configurator\RoutingConfigurator;

class Kernel extends BaseKernel
{
    use MicroKernelTrait;

    public function getCacheDir(): string
    {
        return $this->envDir('APP_CACHE_DIR') ?? parent::getCacheDir();
    }

    public function getLogDir(): string
    {
        return $this->envDir('APP_LOG_DIR') ?? parent::getLogDir();
    }

    private function envDir(string $key): ?string
    {
        foreach ([$_SERVER[$key] ?? null, $_ENV[$key] ?? null] as $value) {
            if (\is_string($value) && $value !== '') {
                return $value;
            }
        }

        return null;
    }

    protected function configureRoutes(RoutingConfigurator $routes): void
    {
        $routes->import('../../config/{routes}/'.$this->environment.'/*.yaml');
        $routes->import('../../config/{routes}/*.yaml');

        if (\is_file(\dirname(dirname(__DIR__)).'/config/routes.yaml')) {
            $routes->import('../../config/routes.yaml');
        } else {
            $routes->import('../../config/{routes}.php');
        }

        $routes->import('../../src/*/config/{routes}/'.$this->environment.'/*.yaml');
        $routes->import('../../src/*/config/{routes}/*.yaml');
        $routes->import('../../src/*/config/routes.yaml');
    }
}
