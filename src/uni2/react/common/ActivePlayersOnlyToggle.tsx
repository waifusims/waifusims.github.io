import { ToggleSwitch } from "#src/common/react/ToggleSwitch";
import { ACTIVE_UI_ENABLED } from "#src/uni2/domain/models/featureFlags";

export function ActivePlayersOnlyToggle({
	on,
	onChange,
	disabled,
}: {
	on: boolean;
	onChange: (v: boolean) => void;
	disabled?: boolean;
}) {
	if (!ACTIVE_UI_ENABLED) return null;
	return (
		<ToggleSwitch
			on={on}
			onChange={onChange}
			disabled={disabled}
			label="Active players only"
		/>
	);
}
