import { ActionIcon } from "@mantine/core";
import { TbUserCircle } from "react-icons/tb";
import { useNavigate } from "react-router-dom";

export function PersonalLink() {
	const navigate = useNavigate();
	return (
		<ActionIcon
			onClick={() => navigate("/fns?section=profile")}
			variant="default"
			aria-label="Настройки пользователя"
			size="xl"
			radius="100%"
		>
			<TbUserCircle />
		</ActionIcon>
	);
}
