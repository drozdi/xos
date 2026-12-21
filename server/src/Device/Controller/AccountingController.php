<?php

namespace Device\Controller;

use App\Attribute\Access;
use Device\Repository\AccountingRepository;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Annotation\Route;

#[Route('/api/device/accounting')]
#[Access('device.device')]
class AccountingController extends AbstractController
{
    #[Route('/list/select', methods: ['POST'])]
    #[Access('can_read')]
    public function select(Request $request, AccountingRepository $AccountingRepository): JsonResponse
    {
        $req = array_merge([
            't' => 'list',
            'limit' => -1,
            'offset' => 1,
            'sortBy' => [[
                'key' => 'ad.sort',
                'order' => 'ASC',
            ], [
                'key' => 'ad.code',
                'order' => 'ASC',
            ], [
                'key' => 'ad.name',
                'order' => 'ASC',
            ]],
            'filters' => [],
        ], $request->toArray());
        $req = \App\Http\PageQuery::applyToList($req);
        $totalItems = $AccountingRepository->cnt($req['filters']);
        $rows = $AccountingRepository->fetchList($req['filters'], $req['sortBy'], $req['limit'], $req['offset'], 'a');
        $items = [];
        foreach ($rows as $t) {
            $items[] = [
                'value' => $t->getId(),
                'label' => $t->getDevice()->getCode(),
                'sublabel' => $t->getName(),
            ];
        }
        $start = $req['limit'] * ($req['offset'] - 1);
        $end = ($req['limit'] > 0 ? $req['limit'] * $req['offset'] : $totalItems) - 1;
        $end = $end > $totalItems - 1 ? $totalItems - 1 : $end;

        return $this->json($items, Response::HTTP_OK, [
            'Content-Range' => sprintf('items %d-%d/%d', $start, $end, $totalItems),
        ]);
    }

    #[Route('/list', methods: ['POST'])]
    #[Access('can_read')]
    public function list(Request $request, AccountingRepository $AccountingRepository): JsonResponse
    {
        /*throw $this->createNotFoundException(
            'No product found for id'
        );//*/
        $req = array_merge([
            't' => 'list',
            'limit' => -1,
            'offset' => 1,
            'sortBy' => [[
                'key' => 'ad.sort',
                'order' => 'ASC',
            ], [
                'key' => 'ad.code',
                'order' => 'ASC',
            ], [
                'key' => 'ad.name',
                'order' => 'ASC',
            ]],
            'filters' => [],
        ], $request->toArray());
        $req = \App\Http\PageQuery::applyToList($req);
        $totalItems = $AccountingRepository->cnt($req['filters']);
        $rows = $AccountingRepository->fetchList($req['filters'], $req['sortBy'], $req['limit'], $req['offset'], 'a');
        $items = [];
        switch ($req['t']) {
            case 'select':
                foreach ($rows as $t) {
                    $items[] = [
                        'value' => $t->getId(),
                        'label' => $t->getDevice()->getCode(),
                        'sublabel' => $t->getName(),
                    ];
                }
                break;
            default:
                foreach ($rows as $t) {
                    $items[] = $t;
                }
                break;
        }
        $start = $req['limit'] * ($req['offset'] - 1);
        $end = ($req['limit'] > 0 ? $req['limit'] * $req['offset'] : $totalItems) - 1;
        $end = $end > $totalItems - 1 ? $totalItems - 1 : $end;

        return $this->json($items, Response::HTTP_OK, [
            'Content-Range' => sprintf('items %d-%d/%d', $start, $end, $totalItems),
        ]);
    }
}
