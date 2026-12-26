import { type ComboboxItem } from '@mantine/core';
import {
	TbBriefcase,
	TbBuildingBank,
	TbCards,
	TbCar,
	TbCash,
	TbCashBanknote,
	TbCoin,
	TbCreditCard,
	TbDeviceMobile,
	TbGift,
	TbHeart,
	TbHome,
	TbLock,
	TbPigMoney,
	TbPlane,
	TbReceipt,
	TbReportMoney,
	TbShoppingCart,
	TbStar,
	TbWallet,
} from 'react-icons/tb';

export const ACCOUNT_ICONS: Record<string, typeof TbCards> = {
	cards: TbCards,
	wallet: TbWallet,
	cash: TbCash,
	'building-bank': TbBuildingBank,
	'credit-card': TbCreditCard,
	'pig-money': TbPigMoney,
	coin: TbCoin,
	'cash-banknote': TbCashBanknote,
	receipt: TbReceipt,
	home: TbHome,
	car: TbCar,
	'shopping-cart': TbShoppingCart,
	briefcase: TbBriefcase,
	mobile: TbDeviceMobile,
	plane: TbPlane,
	gift: TbGift,
	heart: TbHeart,
	star: TbStar,
	lock: TbLock,
	money: TbReportMoney,
};

const ACCOUNT_ICON_LABELS: Record<string, string> = {
	cards: 'Карты',
	wallet: 'Кошелёк',
	cash: 'Наличные',
	'building-bank': 'Банк',
	'credit-card': 'Кредитка',
	'pig-money': 'Копилка',
	coin: 'Монета',
	'cash-banknote': 'Купюра',
	receipt: 'Чек',
	home: 'Дом',
	car: 'Авто',
	'shopping-cart': 'Покупки',
	briefcase: 'Работа',
	mobile: 'Телефон',
	plane: 'Поездки',
	gift: 'Подарки',
	heart: 'Семья',
	star: 'Избранное',
	lock: 'Сейф',
	money: 'Деньги',
};

const dataSelect: ComboboxItem[] = Object.keys(ACCOUNT_ICONS).map((value) => ({
	value,
	label: ACCOUNT_ICON_LABELS[value] ?? value,
}));

const findByCode = (code: string) => {
	return ACCOUNT_ICONS[code] || TbCards;
};

export function useEnumsIcons() {
	return {
		isLoading: false,
		dataSelect,
		findByCode,
	};
}
