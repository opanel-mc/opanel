import { memo } from "react";
import { getSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";
import SteveAvatar from "@/assets/images/steve-avatar.png";

export const PlayerAvatar = memo(function PlayerAvatar({
  name,
  provider = getSettings("players.avatar-provider"),
  className
}: {
  name: string
  provider?: string
  className?: string
}) {
  return (
    <img
      src={provider + name}
      alt={name}
      width={17}
      height={17}
      className={cn("image-pixelated", className)}
      onError={({ currentTarget }) => {
        if(currentTarget.getAttribute("src") !== SteveAvatar.src) currentTarget.src = SteveAvatar.src;
      }}/>
  );
});
